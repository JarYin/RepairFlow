import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';

const COST = { N: 2 ** 15, r: 8, p: 1 };
const KEY_BYTES = 32;

function derive(password: string, salt: Buffer, cost: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    // scrypt needs 128 * N * r bytes, which is exactly Node's default ceiling.
    const options = { ...cost, maxmem: 64 * 1024 * 1024 };
    scrypt(password, salt, KEY_BYTES, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/** `scrypt$N$r$p$salt$key`, so the cost can rise later without breaking old hashes. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return [
    'scrypt',
    COST.N,
    COST.r,
    COST.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

// Verified against when there is no User, so that answer takes as long as a wrong
// password and does not reveal which login names exist.
const NOBODY = `scrypt$${COST.N}$${COST.r}$${COST.p}$${'A'.repeat(22)}$${'A'.repeat(43)}`;

export async function verifyPassword(
  password: string,
  hash: string | null | undefined,
): Promise<boolean> {
  const [, N, r, p, salt, key] = (hash ?? NOBODY).split('$');
  const actual = await derive(password, Buffer.from(salt, 'base64url'), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  const expected = Buffer.from(key, 'base64url');
  return timingSafeEqual(actual, expected) && Boolean(hash);
}

/** A 256-bit secret for links and refresh tokens. */
export const randomToken = () => randomBytes(32).toString('base64url');

/** Enough for secrets that are already random, unlike passwords. */
export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
