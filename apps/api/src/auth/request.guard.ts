import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CSRF_HEADER } from '@repairflow/contracts';
import type { Request } from 'express';
import { PUBLIC_ROUTE, type PublicOptions } from '../actor.js';
import { apiError } from '../errors.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';
import { TokensService, type AccessClaims } from './tokens.service.js';

export type ClaimsRequest = Request & { claims?: AccessClaims };

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The checks that need no database, for every route: Origin on anything that changes
 * data, then the access token and the CSRF token unless the route is public.
 */
@Injectable()
export class RequestGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ClaimsRequest>();
    const open = this.reflector.getAllAndOverride<PublicOptions | undefined>(
      PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );
    const changes = !SAFE_METHODS.has(request.method);

    if (
      changes &&
      !open?.allowAnyOrigin &&
      !this.config.allowedOrigins.has(request.headers.origin ?? '')
    ) {
      throw apiError(403, 'BAD_ORIGIN', 'คำขอมาจากแหล่งที่ไม่อนุญาต');
    }
    if (open) return true;

    const claims = await this.tokens.readAccessToken(request);
    if (!claims) {
      throw apiError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    }
    if (
      changes &&
      !this.tokens.isCsrfToken(request.header(CSRF_HEADER), claims.sessionId)
    ) {
      throw apiError(403, 'BAD_CSRF', 'CSRF token ไม่ถูกต้อง');
    }
    request.claims = claims;
    return true;
  }
}
