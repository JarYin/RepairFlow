import { Injectable } from '@nestjs/common';
import { BlobNotFoundError, del, get, put } from '@vercel/blob';
import {
  type BlobFile,
  SpikeBlobStore,
  type StoredBlob,
} from './spike-blob-store.js';

/**
 * Vercel Blob with `access: 'private'` on every call. The token comes from
 * BLOB_READ_WRITE_TOKEN, which the SDK reads itself.
 */
@Injectable()
export class VercelSpikeBlobStore extends SpikeBlobStore {
  async put(
    pathname: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<StoredBlob> {
    const result = await put(pathname, bytes, {
      access: 'private',
      contentType,
      addRandomSuffix: false,
      allowOverwrite: false,
      // Backstop if the experiment dies before it deletes the file. 1 day is the
      // smallest the SDK accepts.
      ttlDays: 1,
    });
    return { pathname: result.pathname, url: result.url };
  }

  async read(pathname: string): Promise<BlobFile | null> {
    // useCache: false because the experiment reads again after a delete, and a copy
    // left in the CDN would answer as if the file still existed.
    const result = await get(pathname, {
      access: 'private',
      useCache: false,
    }).catch((error: unknown) => {
      if (error instanceof BlobNotFoundError) return null;
      throw error;
    });
    if (result === null || result.statusCode !== 200) return null;
    const bytes = Buffer.from(await new Response(result.stream).arrayBuffer());
    return { bytes, contentType: result.blob.contentType };
  }

  async remove(pathname: string): Promise<void> {
    await del(pathname);
  }
}
