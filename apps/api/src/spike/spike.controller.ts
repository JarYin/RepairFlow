import { randomUUID } from 'node:crypto';
import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../actor.js';
import { SpikeSecretGuard } from './spike-secret.guard.js';

const PROBE_COOKIE = 'spike_probe';

function hasCookie(request: Request, name: string): boolean {
  const header = request.header('cookie') ?? '';
  return header.split(';').some((pair) => pair.trim().startsWith(`${name}=`));
}

@Public({ allowAnyOrigin: true })
@Controller('spike')
@UseGuards(SpikeSecretGuard)
export class SpikeController {
  @Get('ping')
  ping() {
    return { ok: true, uptimeSeconds: process.uptime() };
  }

  // The same attributes the real auth cookies will have (ADR-0004), so the experiment
  // proves what Sprint 2 depends on.
  @Get('cookie/set')
  setCookie(@Res({ passthrough: true }) response: Response) {
    response.cookie(PROBE_COOKIE, randomUUID(), {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/api/spike',
    });
    return { ok: true };
  }

  @Get('cookie/check')
  checkCookie(@Req() request: Request) {
    return { received: hasCookie(request, PROBE_COOKIE) };
  }
}
