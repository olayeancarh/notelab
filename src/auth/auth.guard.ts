import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { OPTIONS } from '../common/tokens.js';
import type { Options } from '../options.js';
import { AuthService, type AuthInfo } from './auth.service.js';
import { readCookie, SESSION_COOKIE } from './cookies.js';

export type AuthedRequest = Request & { auth?: AuthInfo };

const PUBLIC = 'public';

/** Marks a route that needs no login. Every other route is protected. */
export const Public = () => SetMetadata(PUBLIC, true);

/** The user and token of the current request. Only on protected routes. */
export const Auth = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthedRequest>().auth,
);

/** `Authorization: Bearer <token>`. Anything else counts as no token. */
function bearerToken(req: Request): string | undefined {
  return req.headers.authorization?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
}

/** Step 2 of contract D.1. The header wins over the cookie, and the cookie counts only in cookie mode (D.3). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    @Inject(OPTIONS) private readonly options: Options,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()]))
      return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const cookie =
      this.options.authMode === 'cookie' ? readCookie(req.headers.cookie, SESSION_COOKIE) : undefined;
    req.auth = this.auth.authenticate(bearerToken(req) ?? cookie);
    return true;
  }
}
