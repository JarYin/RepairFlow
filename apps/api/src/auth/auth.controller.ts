import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  CSRF_HEADER,
  loginRequestSchema,
  recoverRequestSchema,
  regenerateRecoveryCodesRequestSchema,
  signupRequestSchema,
  useAccessLinkRequestSchema,
  type LoginRequest,
  type RecoverRequest,
  type SignupRequest,
  type UseAccessLinkRequest,
} from '@repairflow/contracts';
import type { Request, Response } from 'express';
import {
  AllowedWhenSuspended,
  CurrentActor,
  forbidUnless,
  Public,
  type Actor,
} from '../actor.js';
import { apiError } from '../errors.js';
import { ZodPipe } from '../validation.js';
import { AuthService, type SignedIn } from './auth.service.js';
import { readCookie, REFRESH_COOKIE, TokensService } from './tokens.service.js';

// Vercel sets these from the connection and replaces whatever the client sent.
function clientAddress(request: Request): string {
  const forwarded = request.header('x-forwarded-for')?.split(',')[0].trim();
  return (
    request.header('x-real-ip') ||
    forwarded ||
    request.socket.remoteAddress ||
    ''
  );
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  private async signedIn(response: Response, { me, tokens }: SignedIn) {
    await this.tokens.setCookies(response, tokens);
    return me;
  }

  @Public()
  @Post('signup')
  async signUp(
    @Body(new ZodPipe(signupRequestSchema)) body: SignupRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.signUp(body, clientAddress(request));
    const me = await this.signedIn(response, result);
    return { ...me, recoveryCodes: result.recoveryCodes };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async logIn(
    @Body(new ZodPipe(loginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.signedIn(response, await this.auth.logIn(body));
  }

  @Public()
  @Post('access-link')
  @HttpCode(200)
  async useAccessLink(
    @Body(new ZodPipe(useAccessLinkRequestSchema)) body: UseAccessLinkRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.signedIn(response, await this.auth.useAccessLink(body));
  }

  @Public()
  @Post('recover')
  @HttpCode(200)
  async recover(
    @Body(new ZodPipe(recoverRequestSchema)) body: RecoverRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.signedIn(response, await this.auth.recover(body));
  }

  // Public because the access token has usually expired by now. The refresh token is
  // what authenticates, and SameSite=Strict plus the Origin check guard it.
  @Public()
  @Post('refresh')
  @HttpCode(204)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const tokens = await this.auth.refresh(readCookie(request, REFRESH_COOKIE));
    if (!tokens) {
      this.tokens.clearCookies(response);
      throw apiError(401, 'UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบ');
    }
    await this.tokens.setCookies(response, tokens);
  }

  // Public, as refresh is, and under its path, which is the only one the browser sends
  // the refresh token to. The CSRF token is checked once the session is known.
  @Public()
  @Post('refresh/revoke')
  @HttpCode(204)
  async revokeRefreshToken(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.revokeByRefreshToken(
      readCookie(request, REFRESH_COOKIE),
      (sessionId) =>
        this.tokens.isCsrfToken(request.header(CSRF_HEADER), sessionId),
    );
    this.tokens.clearCookies(response);
  }

  @AllowedWhenSuspended()
  @Post('logout')
  @HttpCode(204)
  async logOut(
    @CurrentActor() actor: Actor,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.revoke(actor.sessionId);
    this.tokens.clearCookies(response);
  }

  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor);
  }

  @Post('recovery-codes')
  @HttpCode(200)
  async regenerateRecoveryCodes(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe(regenerateRecoveryCodesRequestSchema))
    body: { password: string },
  ) {
    forbidUnless(actor.role === 'OWNER');
    return {
      recoveryCodes: await this.auth.regenerateRecoveryCodes(
        actor,
        body.password,
      ),
    };
  }
}
