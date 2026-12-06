import { BlobNotFoundError, del, get, put } from '@vercel/blob';
import { VercelSpikeBlobStore } from '../src/spike/vercel-spike-blob-store.js';

vi.mock('@vercel/blob', () => ({
  put: vi.fn(),
  get: vi.fn(),
  del: vi.fn(),
  BlobNotFoundError: class BlobNotFoundError extends Error {},
}));

const BYTES = Buffer.from([1, 2, 3, 4]);

function streamOf(bytes: Buffer): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(bytes));
      controller.close();
    },
  });
}

describe('VercelSpikeBlobStore', () => {
  afterEach(() => vi.resetAllMocks());

  // The whole experiment is about private blobs. A public blob would pass every other
  // check here and leave Work Order photos open to anyone with the URL.
  it('uploads as a private blob that expires on its own', async () => {
    vi.mocked(put).mockResolvedValue({
      pathname: 'spike/a.png',
      url: 'https://store.example/spike/a.png',
    } as Awaited<ReturnType<typeof put>>);

    const result = await new VercelSpikeBlobStore().put(
      'spike/a.png',
      BYTES,
      'image/png',
    );

    expect(put).toHaveBeenCalledWith('spike/a.png', BYTES, {
      access: 'private',
      contentType: 'image/png',
      addRandomSuffix: false,
      allowOverwrite: false,
      // Backstop if the script dies before it deletes the file.
      ttlDays: 1,
    });
    expect(result).toEqual({
      pathname: 'spike/a.png',
      url: 'https://store.example/spike/a.png',
    });
  });

  it('reads the blob through the token, not through its public URL', async () => {
    vi.mocked(get).mockResolvedValue({
      statusCode: 200,
      stream: streamOf(BYTES),
      headers: new Headers(),
      blob: { contentType: 'image/png', size: BYTES.length },
    } as unknown as Awaited<ReturnType<typeof get>>);

    const file = await new VercelSpikeBlobStore().read('spike/a.png');

    expect(get).toHaveBeenCalledWith('spike/a.png', {
      access: 'private',
      useCache: false,
    });
    expect(file).toEqual({ bytes: BYTES, contentType: 'image/png' });
  });

  it('reports a missing blob as null', async () => {
    vi.mocked(get).mockResolvedValue(null);

    expect(await new VercelSpikeBlobStore().read('spike/gone.png')).toBeNull();
  });

  // The SDK types say get() returns null when there is no blob, but nothing has run it
  // against a real store yet. If it throws instead, a missing file must still read as
  // missing, not as a server error.
  it('reports a missing blob as null when the SDK throws not-found', async () => {
    vi.mocked(get).mockRejectedValue(new BlobNotFoundError());

    expect(await new VercelSpikeBlobStore().read('spike/gone.png')).toBeNull();
  });

  it('does not hide other failures as a missing blob', async () => {
    vi.mocked(get).mockRejectedValue(new Error('token rejected'));

    await expect(
      new VercelSpikeBlobStore().read('spike/a.png'),
    ).rejects.toThrow('token rejected');
  });

  it('deletes by pathname', async () => {
    await new VercelSpikeBlobStore().remove('spike/a.png');

    expect(del).toHaveBeenCalledWith('spike/a.png');
  });
});
