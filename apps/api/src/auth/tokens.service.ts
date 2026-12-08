import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CSRF_COOKIE } from '@repairflow/contracts';
import type { Request, Response, CookieOptions } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';

export const ACCESS_COOKIE = 'rf_access';
export const REFRESH_COOKIE = 'rf_refresh';
// The browser sends the refresh token to this path and nowhere else.
const REFRESH_PATH = '/api/auth/refresh';

// A Platform Admin token (Sprint 5) gets its own audience, so neither works as the
// other (ADR-0004).
const AUDIENCE = 'repairflow:shop';
const ACCESS_SECONDS = 10 * 60;
export const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export interface AccessClaims {
  userId: string;
  shopId: string;
  sessionId: string;
}

export interface SessionTokens extends AccessClaims {
  /** The secret half of the refresh cookie. The database keeps only its hash. */
  refreshSecret: string;
}

const base: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
};

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}

@Injectable()
export class TokensService {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  private signAccessToken({ userId, shopId, sessionId }: AccessClaims) {
    return new SignJWT({ shop: shopId, sid: sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_SECONDS}s`)
      .sign(this.config.jwtSecret);
  }

  /** Null for a token that is missing, expired, altered or meant for someone else. */
  async readAccessToken(request: Request): Promise<AccessClaims | null> {
    const token = readCookie(request, ACCESS_COOKIE);
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.config.jwtSecret, {
        algorithms: ['HS256'],
        audience: AUDIENCE,
        requiredClaims: ['sub', 'exp'],
      });
      return {
        userId: payload.sub as string,
        shopId: payload.shop as string,
        sessionId: payload.sid as string,
      };
    } catch {
      return null;
    }
  }

  // Tied to the session, so a token planted by someone else does not match.
  private csrfToken(sessionId: string): string {
    return createHmac('sha256', this.config.jwtSecret)
      .update(`csrf:${sessionId}`)
      .digest('base64url');
  }

  isCsrfToken(value: string | undefined, sessionId: string): boolean {
    const expected = Buffer.from(this.csrfToken(sessionId));
    const actual = Buffer.from(value ?? '');
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  }

  async setCookies(response: Response, session: SessionTokens): Promise<void> {
    response.cookie(ACCESS_COOKIE, await this.signAccessToken(session), {
      ...base,
      path: '/api',
      maxAge: ACCESS_SECONDS * 1000,
    });
    // The Shop id only picks which Shop to look in. The secret is what proves it.
    response.cookie(
      REFRESH_COOKIE,
      `${session.shopId}.${session.refreshSecret}`,
      { ...base, path: REFRESH_PATH, maxAge: REFRESH_MS },
    );
    // Readable by the Web on purpose: it echoes this value in a header.
    response.cookie(CSRF_COOKIE, this.csrfToken(session.sessionId), {
      ...base,
      httpOnly: false,
      path: '/',
      maxAge: SESSION_MS,
    });
  }

  clearCookies(response: Response): void {
    response.clearCookie(ACCESS_COOKIE, { ...base, path: '/api' });
    response.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_PATH });
    response.clearCookie(CSRF_COOKIE, { ...base, httpOnly: false, path: '/' });
  }
}
