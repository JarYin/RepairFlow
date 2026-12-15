/** Drizzle wraps what pg raised, so the SQLSTATE sits on `cause`. */
function sqlState(error: unknown): string | undefined {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return cause?.code ?? code;
}

export const isUniqueViolation = (error: unknown) =>
  sqlState(error) === '23505';

/** Postgres aborted this transaction to break a deadlock with another. */
export const isDeadlock = (error: unknown) => sqlState(error) === '40P01';
