import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

export const SPIKE_SECRET_HEADER = 'x-spike-secret';

// timingSafeEqual needs equal lengths, and comparing the raw strings would leak the
// length of the secret. Hashing both sides gives two 32-byte values to compare.
function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** Lets a request through only when it carries the spike secret in a header. */
@Injectable()
export class SpikeSecretGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor() {
    const secret = process.env.SPIKE_SECRET;
    // Failing here stops the app from starting. Without it, an empty secret would
    // leave the experiment endpoints open on production.
    if (!secret) {
      throw new Error('SPIKE_SECRET must be set when SPIKE_ENABLED is set');
    }
    this.expected = digest(secret);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.header(SPIKE_SECRET_HEADER);
    if (
      provided === undefined ||
      !timingSafeEqual(digest(provided), this.expected)
    ) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
