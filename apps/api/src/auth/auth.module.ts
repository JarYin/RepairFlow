import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ShopsModule } from '../shops/shops.module.js';
import { UsersModule } from '../users/users.module.js';
import { AUTH_CONFIG, readAuthConfig } from './auth.config.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RequestGuard } from './request.guard.js';
import { ShopTransactionInterceptor } from './shop-transaction.interceptor.js';
import { TokensService } from './tokens.service.js';

// The guard and interceptor are global: a new route is protected without asking, and
// opts out with @Public().
@Module({
  imports: [DatabaseModule, ShopsModule, UsersModule, AuditLogsModule],
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: readAuthConfig },
    TokensService,
    AuthService,
    { provide: APP_GUARD, useClass: RequestGuard },
    { provide: APP_INTERCEPTOR, useClass: ShopTransactionInterceptor },
  ],
})
export class AuthModule {}
