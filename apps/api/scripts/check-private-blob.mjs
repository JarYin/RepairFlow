// Checks that Work Order photos can be kept safe in Vercel Blob (ticket 09). From
// outside, through the Web origin that a user takes, it:
//   1. uploads a test image through the API,
//   2. reads it back through the API and compares it byte for byte,
//   3. opens the Blob URL directly with no credentials, which must be refused,
//   4. deletes the image and checks it is gone.
//
//   SPIKE_SECRET=... node scripts/check-private-blob.mjs https://<web-domain>
//
// The image is random pixels made here, so no real photo is involved. Step 4 runs even
// when an earlier step fails. If it cannot, the script says which file is left; the API
// also gave it a 1-day expiry, so it goes away on its own.
//
// Needs the API to have SPIKE_ENABLED, SPIKE_SECRET and BLOB_READ_WRITE_TOKEN set, and a
// Blob store created as PRIVATE on Vercel. Against a public store the upload fails, and
// that is also an answer.
import { createHash, randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

const [baseUrl] = process.argv.slice(2);
const secret = process.env.SPIKE_SECRET;
if (!baseUrl || !secret) {
  console.error('Usage: SPIKE_SECRET=... node scripts/check-private-blob.mjs <web-origin>');
  process.exit(2);
}

const CHECK_COUNT = 4;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// A valid PNG of random RGB pixels, built by hand to avoid an image dependency.
function randomPng(side = 32) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  const rows = [];
  for (let y = 0; y < side; y++) rows.push(Buffer.concat([Buffer.from([0]), randomBytes(side * 3)]));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const seconds = (started) => ((performance.now() - started) / 1000).toFixed(2);
const blobRoute = (pathname) => `/api/spike/blob?pathname=${encodeURIComponent(pathname)}`;

const api = (path, init = {}) =>
  fetch(new URL(path, baseUrl), {
    ...init,
    headers: { 'x-spike-secret': secret, ...init.headers },
  });

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}`);
}

async function describeFailure(response) {
  return `${response.status} ${(await response.text()).slice(0, 200)}`;
}

const image = randomPng();
const sent = sha256(image);
console.log(`Test image: ${image.length} bytes, sha256 ${sent.slice(0, 16)}...`);

let stored;
try {
  const started = performance.now();
  const response = await api('/api/spike/blob', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: image,
  });
  if (!response.ok) {
    record('upload through the API', false, await describeFailure(response));
  } else {
    stored = await response.json();
    record('upload through the API', true, `${stored.pathname} in ${seconds(started)}s`);
  }
} catch (error) {
  record('upload through the API', false, error.message);
  // The server may have stored the file before the connection failed, and there is no
  // pathname to delete. Only the expiry the API sets will remove it then.
  console.log('If the upload reached the API, the file expires by itself within 1 day.');
}

if (stored) {
  try {
    const started = performance.now();
    const response = await api(blobRoute(stored.pathname));
    if (!response.ok) {
      record('read back through the API', false, await describeFailure(response));
    } else {
      const bytes = Buffer.from(await response.arrayBuffer());
      const same = sha256(bytes) === sent;
      record(
        'read back through the API',
        same,
        same
          ? `identical, ${bytes.length} bytes in ${seconds(started)}s`
          : `differs: got ${bytes.length} bytes, sha256 ${sha256(bytes).slice(0, 16)}...`,
      );
    }
  } catch (error) {
    record('read back through the API', false, error.message);
  }

  try {
    // No credentials and no redirect following: a redirect to a signed URL would be an
    // opening, and following it would hide that.
    const response = await fetch(stored.url, { redirect: 'manual' });
    // Only 401 and 403 mean "closed to you". A 404 or 5xx would also keep the bytes from
    // us, but for a reason that proves nothing about privacy, so it is not a pass.
    const refused = response.status === 401 || response.status === 403;
    record(
      'Blob URL refuses a caller with no credentials',
      refused,
      refused
        ? `answered ${response.status}`
        : response.ok
          ? `answered ${response.status}: ANYONE WITH THIS URL CAN OPEN THE FILE`
          : `answered ${response.status}, not 401 or 403: check by hand before trusting it`,
    );
  } catch (error) {
    // A network error says nothing about whether the file is closed, so it is not a pass.
    record('Blob URL refuses a caller with no credentials', false, `no answer: ${error.message}`);
  }

  let deleted = false;
  try {
    const response = await api(blobRoute(stored.pathname), { method: 'DELETE' });
    if (!response.ok) {
      record('delete the test image', false, await describeFailure(response));
    } else {
      // useCache is off on the API side, so a copy left in the CDN cannot answer here.
      const after = await api(blobRoute(stored.pathname));
      deleted = after.status === 404;
      record('delete the test image', deleted, deleted ? 'gone (404 on read)' : `read answered ${after.status} after delete`);
    }
  } catch (error) {
    record('delete the test image', false, error.message);
  }
  if (!deleted) {
    console.log(`LEFT BEHIND: ${stored.pathname} (expires by itself within 1 day; delete it in the Vercel dashboard to be sure)`);
  }
}

const passed = results.length > 0 && results.every((r) => r.ok) && results.length === CHECK_COUNT;
console.log(`\n${passed ? 'PASS' : 'FAIL'}: ${results.filter((r) => r.ok).length}/${CHECK_COUNT} checks`);
process.exit(passed ? 0 : 1);
