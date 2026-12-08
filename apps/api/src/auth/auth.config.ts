export interface AuthConfig {
  jwtSecret: Uint8Array;
  /** Exact origins of the Web. A browser request that changes data must carry one. */
  allowedOrigins: ReadonlySet<string>;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

// There are no fallbacks. A default secret in a public repo would let anyone sign a
// token for any Shop, so the API does not start without these.
export function readAuthConfig(): AuthConfig {
  const secret = process.env.JWT_SECRET ?? '';
  if (secret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters');
  }
  const origins = (process.env.WEB_ORIGIN ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => new URL(value).origin);
  if (origins.length === 0) {
    throw new Error('WEB_ORIGIN must be set to the origin of the Web');
  }
  return {
    jwtSecret: new TextEncoder().encode(secret),
    allowedOrigins: new Set(origins),
  };
}
