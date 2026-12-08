import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SpikeBlobStore } from './spike-blob-store.js';
import { Public } from '../actor.js';
import { SpikeSecretGuard } from './spike-secret.guard.js';

const MAX_BYTES = 1024 * 1024;

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

// The secret holder can still only touch files this experiment made, never other
// blobs in the store. No second slash, so `spike/../x` cannot climb out.
const SPIKE_PATHNAME = /^spike\/[\w-]+\.[a-z]+$/;

function requirePathname(value: unknown): string {
  if (typeof value !== 'string' || !SPIKE_PATHNAME.test(value)) {
    throw new BadRequestException('pathname must look like spike/<name>.<ext>');
  }
  return value;
}

async function readBody(request: Request): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  // Keeps reading past the limit and keeps nothing: answering before the client has
  // finished sending, or leaving the loop early, makes Node reset the connection, and
  // the client then sees a network error instead of the 413. Only a caller with the
  // secret gets this far.
  for await (const chunk of request) {
    const buffer = chunk as Buffer;
    total += buffer.length;
    if (total <= MAX_BYTES) chunks.push(buffer);
  }
  if (total > MAX_BYTES) throw new PayloadTooLargeException();
  return Buffer.concat(chunks);
}

/**
 * The private Blob experiment (ticket 09): put a file in, read it back through this API
 * and delete it. That the Blob URL itself is closed to outsiders is checked from outside
 * by scripts/check-private-blob.mjs, since nothing in here can see that.
 */
@Public({ allowAnyOrigin: true })
@Controller('spike/blob')
@UseGuards(SpikeSecretGuard)
export class SpikeBlobController {
  constructor(private readonly store: SpikeBlobStore) {}

  @Post()
  async upload(@Req() request: Request) {
    const contentType = (request.header('content-type') ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const extension = EXTENSION_BY_TYPE[contentType];
    if (!extension) {
      throw new UnsupportedMediaTypeException(
        `Send one of: ${Object.keys(EXTENSION_BY_TYPE).join(', ')}`,
      );
    }
    const bytes = await readBody(request);
    if (bytes.length === 0) throw new BadRequestException('Empty body');

    const stored = await this.store.put(
      `spike/${randomUUID()}.${extension}`,
      bytes,
      contentType,
    );
    return { ...stored, size: bytes.length };
  }

  @Get()
  async read(
    @Query('pathname') pathname: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.store.read(requirePathname(pathname));
    if (file === null) throw new NotFoundException();
    // The bytes come out of the experiment's own API, so mark them as never to be
    // shared or stored by an intermediary.
    response
      .status(200)
      .type(file.contentType)
      .set('Cache-Control', 'private, no-store')
      .send(file.bytes);
  }

  @Delete()
  async remove(@Query('pathname') pathname: unknown) {
    await this.store.remove(requirePathname(pathname));
    return { deleted: true };
  }
}
