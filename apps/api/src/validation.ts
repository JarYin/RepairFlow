import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { apiError } from './errors.js';

/** Checks a body or query against the schema the Web also uses. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const message = result.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
      throw apiError(400, 'VALIDATION', message);
    }
    return result.data;
  }
}
