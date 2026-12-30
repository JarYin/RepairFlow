import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, lastValueFrom, type Observable } from 'rxjs';
import { ALLOWED_WHEN_SUSPENDED, type ActorRequest } from '../actor.js';
import { DatabaseService } from '../database/database.service.js';
import { isDeadlock } from '../database/errors.js';
import { RETRY_ON_DEADLOCK } from '../retry-on-deadlock.js';
import { AuthService, refuseSuspended } from './auth.service.js';
import type { ClaimsRequest } from './request.guard.js';

/**
 * Runs each signed-in request in one transaction of its Shop: the session check, the
 * handler and its Audit Log commit together or not at all. The response is sent only
 * after the commit.
 *
 * On a route marked @RetryOnDeadlock(), a deadlock runs all of that again from the
 * start, in a new transaction, up to MAX_DEADLOCK_RETRIES times.
 */
export const MAX_DEADLOCK_RETRIES = 3;

@Injectable()
export class ShopTransactionInterceptor implements NestInterceptor {
  private readonly logger = new Logger('ShopTransactionInterceptor');

  constructor(
    private readonly database: DatabaseService,
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<ClaimsRequest & ActorRequest>();
    const { claims } = request;
    // Public routes open their own transaction, once they know which Shop.
    if (!claims) return next.handle();

    const allowedWhenSuspended = this.reflector.get<boolean>(
      ALLOWED_WHEN_SUSPENDED,
      context.getHandler(),
    );
    const attempt = () =>
      this.database.runInShopTransaction(claims.shopId, async () => {
        const { actor, shop } = await this.auth.sessionFor(claims);
        // Where the state of the Shop decides what a signed-in request may do.
        if (!allowedWhenSuspended) refuseSuspended(shop);
        request.actor = actor;
        // Each call of handle() runs the pipes and the handler again.
        return lastValueFrom(next.handle(), { defaultValue: undefined });
      });
    const retries = this.reflector.get<boolean>(
      RETRY_ON_DEADLOCK,
      context.getHandler(),
    )
      ? MAX_DEADLOCK_RETRIES
      : 0;
    return from(this.retryingDeadlocks(attempt, retries));
  }

  private async retryingDeadlocks<T>(
    attempt: () => Promise<T>,
    retries: number,
  ): Promise<T> {
    for (let retried = 0; ; retried += 1) {
      try {
        return await attempt();
      } catch (error) {
        if (retried >= retries || !isDeadlock(error)) throw error;
        this.logger.warn('Deadlock, running the transaction again');
      }
    }
  }
}
