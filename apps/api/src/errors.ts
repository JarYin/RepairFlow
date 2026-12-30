import { HttpException } from '@nestjs/common';

/** An error the Web can act on by `code`, with a message it can show as is. */
export function apiError(
  statusCode: number,
  code: string,
  message: string,
): HttpException {
  return new HttpException({ statusCode, code, message }, statusCode);
}

export const badCsrf = () => apiError(403, 'BAD_CSRF', 'CSRF token ไม่ถูกต้อง');
