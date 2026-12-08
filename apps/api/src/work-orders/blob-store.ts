import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { BlobNotFoundError, get, put } from '@vercel/blob';

/** Private files. Nothing here hands out a URL: reading goes through the API. */
export abstract class BlobStore {
  abstract put(
    pathname: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<void>;
  abstract read(pathname: string): Promise<Buffer | null>;
}

class VercelBlobStore extends BlobStore {
  async put(pathname: string, bytes: Buffer, contentType: string) {
    await put(pathname, bytes, {
      access: 'private',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  }

  async read(pathname: string) {
    const result = await get(pathname, { access: 'private' }).catch(
      (error: unknown) => {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      },
    );
    if (result === null || result.statusCode !== 200) return null;
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  }
}

// For laptops and CI, so photos work with no account and no secret.
class DiskBlobStore extends BlobStore {
  private readonly root = join(tmpdir(), 'repairflow-blobs');

  async put(pathname: string, bytes: Buffer) {
    const file = join(this.root, pathname);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }

  read(pathname: string) {
    return readFile(join(this.root, pathname)).catch(() => null);
  }
}

class MissingBlobStore extends BlobStore {
  put(): Promise<never> {
    return Promise.reject(new Error('No Blob store is configured'));
  }

  read(): Promise<never> {
    return this.put();
  }
}

// In production without a token, photos fail and everything else works (AC-08). A
// function's disk does not last, so it is never a silent stand-in there.
export function createBlobStore(): BlobStore {
  // The library takes either a token, or the store id with the token Vercel gives each
  // function (OIDC).
  const { BLOB_READ_WRITE_TOKEN, BLOB_STORE_ID } = process.env;
  if (BLOB_READ_WRITE_TOKEN || BLOB_STORE_ID) return new VercelBlobStore();
  return process.env.NODE_ENV === 'production'
    ? new MissingBlobStore()
    : new DiskBlobStore();
}
