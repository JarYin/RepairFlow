export interface StoredBlob {
  pathname: string;
  url: string;
}

export interface BlobFile {
  bytes: Buffer;
  contentType: string;
}

/**
 * Where the private Blob experiment keeps its files. An abstract class rather than an
 * interface so Nest can use it as the injection token, and tests can swap in a fake
 * without a network or a Vercel store.
 */
export abstract class SpikeBlobStore {
  abstract put(
    pathname: string,
    bytes: Buffer,
    contentType: string,
  ): Promise<StoredBlob>;

  /** The file, or null when there is none at this pathname. */
  abstract read(pathname: string): Promise<BlobFile | null>;

  abstract remove(pathname: string): Promise<void>;
}
