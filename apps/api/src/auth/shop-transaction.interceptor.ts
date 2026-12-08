import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom, type Observable } from 'rxjs';
import type { ActorRequest } from '../actor.js';
import { DatabaseService } from '../database/database.service.js';
import { AuthService } from './auth.service.js';
import type { ClaimsRequest } from './request.guard.js';

/**
 * Runs each signed-in request in one transaction of its Shop: the session check, the
 * handler and its Audit Log commit together or not at all. The response is sent only
 * after the commit.
 */
@Injectable()
export class ShopTransactionInterceptor implements NestInterceptor {
  constructor(
    private readonly database: DatabaseService,
    private readonly auth: AuthService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<ClaimsRequest & ActorRequest>();
    const { claims } = request;
    // Public routes open their own transaction, once they know which Shop.
    if (!claims) return next.handle();

    return from(
      this.database.runInShopTransaction(claims.shopId, async () => {
        request.actor = await this.auth.actorFor(claims);
        return lastValueFrom(next.handle(), { defaultValue: undefined });
      }),
    );
  }
}
