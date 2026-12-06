// Checks that SET LOCAL does not leak between requests through the Neon pooler
// (ticket 08). It calls /api/spike/set-local/* through the Web origin, the path a real
// request takes, with Shop ids it makes up, so no real Shop data is involved.
//
//   SPIKE_SECRET=... node scripts/probe-set-local.mjs https://<web-domain> [rounds] [shops]
//
// Defaults: 100 rounds (the spec's minimum), 4 Shops. Each round sends one read for
// every Shop and two reads that set no Shop, all at once, so the pool and the pooler
// must serve different Shops from reused connections at the same moment. A read for a
// Shop must see only that Shop's own row, and a read with no Shop must see zero rows
// and no Shop value. The result is PASS only with at least 100 rounds, no violation and
// no failed call and a pooler host in DATABASE_URL (ALLOW_DIRECT=1 skips that, for local
// runs only), FAIL on any violation or a role that is not app_tenant, INCONCLUSIVE otherwise.
const REQUIRED_ROUNDS = 100;

const [baseUrl, roundsArg = String(REQUIRED_ROUNDS), shopsArg = '4'] =
  process.argv.slice(2);
const secret = process.env.SPIKE_SECRET;
if (!baseUrl || !secret) {
  console.error('Usage: SPIKE_SECRET=... node scripts/probe-set-local.mjs <web-origin> [rounds] [shops]');
  process.exit(2);
}
const rounds = Number(roundsArg);
const shopCount = Number(shopsArg);
if (!Number.isInteger(rounds) || rounds < 1 || !Number.isInteger(shopCount) || shopCount < 2) {
  console.error('rounds must be a whole number of at least 1, and shops a whole number of at least 2');
  process.exit(2);
}

async function call(method, path) {
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: { 'x-spike-secret': secret },
    // The same URL repeats every round, and a cache in between would answer without
    // reaching the database, which would make a leak invisible.
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`${method} ${path.split('?')[0]} answered ${response.status}`);
  return response.json();
}

const violations = [];
const failures = [];
const timings = [];
const timed = async (work) => {
  const started = performance.now();
  try {
    return await work();
  } finally {
    timings.push(performance.now() - started);
  }
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// A failed call is not a violation, but it is not a pass either.
const attempt = async (label, work) => {
  try {
    return await work();
  } catch (error) {
    failures.push(`${label}: ${error.message}`);
    return undefined;
  }
};

// The role check comes first because every other result depends on it: a role that
// skips RLS would make the leak checks pass for the wrong reason.
const first = await call('GET', '/api/spike/set-local/unscoped').catch((error) => {
  console.error(`The first call failed: ${error.message}. A 401 means a wrong SPIKE_SECRET, a 404 a wrong origin or no SPIKE_ENABLED, a 500 usually DATABASE_URL.`);
  process.exit(2);
});
console.log(`Role: ${first.role}, rolsuper=${first.rolsuper}, rolbypassrls=${first.rolbypassrls}, pooler host: ${first.viaPooler}`);
if (first.role !== 'app_tenant' || first.rolsuper !== false || first.rolbypassrls !== false) {
  console.log('FAIL: the API is not app_tenant, or its role can skip RLS. Fix DATABASE_URL before reading anything else here.');
  process.exit(1);
}

const shops = Array.from({ length: shopCount }, () => crypto.randomUUID());
await Promise.all(shops.map((shop) => call('POST', `/api/spike/set-local/seed?shop=${shop}`))).catch((error) => {
  console.error(`Seeding failed: ${error.message}`);
  process.exit(2);
});
console.log(`Seeded ${shops.length} made-up Shops, one row each.`);

let requests = 0;
for (let round = 1; round <= rounds; round++) {
  const reads = shops.map((shop) =>
    attempt(`round ${round} read`, () =>
      timed(() => call('GET', `/api/spike/set-local/read?shop=${shop}`)),
    ).then((seen) => ({ shop, seen })),
  );
  const unscoped = [1, 2].map(() =>
    attempt(`round ${round} unscoped`, () => timed(() => call('GET', '/api/spike/set-local/unscoped'))),
  );
  const [shopResults, unscopedResults] = await Promise.all([Promise.all(reads), Promise.all(unscoped)]);
  requests += reads.length + unscoped.length;

  for (const { shop, seen } of shopResults) {
    if (!seen) continue;
    if (seen.count !== 1 || seen.shopIds.length !== 1 || seen.shopIds[0] !== shop) {
      violations.push(`round ${round}: Shop ${shop} saw ${JSON.stringify(seen)}`);
    }
  }
  for (const seen of unscopedResults) {
    if (!seen) continue;
    if (seen.count !== 0 || seen.shopSetting !== null) {
      violations.push(`round ${round}: a request with no Shop saw ${JSON.stringify(seen)}`);
    }
  }
}

console.log(`
Rounds: ${rounds}, requests: ${requests}, failed calls: ${failures.length}, violations: ${violations.length}
Median call time: ${timings.length ? median(timings).toFixed(0) : 'n/a'} ms`);
for (const line of violations.slice(0, 10)) console.log(`  violation: ${line}`);
for (const line of failures.slice(0, 10)) console.log(`  failed: ${line}`);

if (violations.length > 0) {
  console.log('FAIL: SET LOCAL leaked. Write a new ADR before Sprint 2.');
  process.exit(1);
}
if (failures.length > 0) {
  console.log('INCONCLUSIVE: some calls failed, so not every round was checked.');
  process.exit(1);
}
if (!first.viaPooler && process.env.ALLOW_DIRECT !== '1') {
  // Without this, a direct connection would give PASS and say nothing about the pooler.
  console.log('INCONCLUSIVE: DATABASE_URL is not a pooler host. Set ALLOW_DIRECT=1 only for a local run.');
  process.exit(1);
}
if (rounds < REQUIRED_ROUNDS) {
  console.log(`INCONCLUSIVE: the spec needs ${REQUIRED_ROUNDS} rounds, got ${rounds}.`);
  process.exit(1);
}
console.log('PASS');
