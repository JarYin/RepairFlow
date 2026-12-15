import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import {
  IDEMPOTENCY_HEADER,
  idempotencyKeySchema,
} from '@repairflow/contracts';
import type { Request } from 'express';
import { apiError } from './errors.js';

/** The Idempotency-Key header. A route that takes it requires it. */
export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context.switchToHttp().getRequest<Request>();
    const key = idempotencyKeySchema.safeParse(
      request.header(IDEMPOTENCY_HEADER),
    );
    if (!key.success) {
      throw apiError(
        400,
        'IDEMPOTENCY_KEY_REQUIRED',
        'ต้องส่ง header Idempotency-Key ยาวไม่เกิน 200 ตัวอักษร',
      );
    }
    return key.data;
  },
);
