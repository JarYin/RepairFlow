import {
  createParamDecorator,
  ForbiddenException,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { UserRole } from '@repairflow/contracts';
import type { Request } from 'express';

// Shared by every module, and outside all of them: a domain module needs to know who is
// calling without depending on `auth`, which would put it above `auth` in the graph.

/** The signed-in User, checked against the database for this request. */
export interface Actor {
  userId: string;
  sessionId: string;
  role: UserRole;
  /** The Customer a CUSTOMER User is, and null for staff. */
  customerId: string | null;
  shopTimezone: string;
}

export type ActorRequest = Request & { actor?: Actor };

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Actor => {
    const { actor } = context.switchToHttp().getRequest<ActorRequest>();
    if (!actor) throw new Error('This route has no signed-in User');
    return actor;
  },
);

export const PUBLIC_ROUTE = 'repairflow:public';

export interface PublicOptions {
  /** For callers that are not a browser. Never on a route that reads or sets a session. */
  allowAnyOrigin?: boolean;
}

/** No session needed. Without this, every route requires one. */
export const Public = (options: PublicOptions = {}) =>
  SetMetadata(PUBLIC_ROUTE, options);

export const ALLOWED_WHEN_SUSPENDED = 'repairflow:allowed-when-suspended';

/** What a User of a Suspended Shop may still do. Without this, a route refuses them. */
export const AllowedWhenSuspended = () =>
  SetMetadata(ALLOWED_WHEN_SUSPENDED, true);

export function forbidUnless(allowed: boolean): void {
  if (!allowed) {
    throw new ForbiddenException({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'ไม่มีสิทธิ์ทำรายการนี้',
    });
  }
}
