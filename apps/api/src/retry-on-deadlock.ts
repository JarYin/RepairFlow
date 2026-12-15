import { SetMetadata } from '@nestjs/common';

// Shared, and outside all modules, as actor.ts is: a domain module asks for the retry
// without depending on `auth`, which does it.

export const RETRY_ON_DEADLOCK = 'repairflow:retry-on-deadlock';

/**
 * Lets ShopTransactionInterceptor run this route again when Postgres ends its
 * transaction with a deadlock. Only for a route whose every effect is in the
 * database: anything outside it, such as a stored photo, does not roll back and
 * would happen twice.
 */
export const RetryOnDeadlock = () => SetMetadata(RETRY_ON_DEADLOCK, true);
