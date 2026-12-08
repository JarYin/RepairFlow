/** Drizzle wraps what pg raised, so the SQLSTATE sits on `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return (cause?.code ?? code) === '23505';
}
