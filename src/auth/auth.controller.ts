import { Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AcceptBody } from '../common/body-reader.js';
import { toIso } from '../common/clock.js';
import { OPTIONS } from '../common/tokens.js';
import { ApiErrors } from '../common/swagger.js';
import type { Options } from '../options.js';
import { publicUser } from '../store/store.js';
import { Auth, Public } from './auth.guard.js';
import { AuthService, type AuthInfo } from './auth.service.js';
import { clearedSessionCookie, sessionCookie } from './cookies.js';
import { LoginDoc, LoginResponseDoc, RegisterDoc, UserDoc } from './docs.js';
import { validateLogin, validateRegister } from './validate.js';

@ApiTags('Auth')
@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(OPTIONS) private readonly options: Options,
  ) {}

  @Post('register')
  @Public()
  @AcceptBody('json')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create an account. Does not log in. No Location header.' })
  @ApiBody({ type: RegisterDoc })
  @ApiCreatedResponse({ type: UserDoc })
  @ApiErrors(400, 409, 413, 415)
  async register(@Req() req: Request): Promise<unknown> {
    return publicUser(await this.auth.register(validateRegister(req.body)));
  }

  @Post('login')
  @Public()
  @AcceptBody('json', 'form')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Log in with JSON or form data.',
    description:
      'Token mode: the token is in the body. Cookie mode: no token in the body, and a notelab_session cookie is set.',
  })
  @ApiConsumes('application/json', 'application/x-www-form-urlencoded')
  @ApiBody({ type: LoginDoc })
  @ApiOkResponse({ type: LoginResponseDoc })
  @ApiHeader({ name: 'Set-Cookie', description: 'Cookie mode only: notelab_session', required: false })
  @ApiErrors(400, 401, 413, 415)
  async login(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<unknown> {
    const { email, password } = validateLogin(req.body);
    const { user, token, expiresAt } = await this.auth.login(email, password, this.options.tokenTtl);
    const body = { expiresAt: toIso(expiresAt), user: publicUser(user) };
    if (this.options.authMode === 'token') return { token, ...body };
    res.setHeader('Set-Cookie', sessionCookie(token, this.options.tokenTtl));
    return body;
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Log out. This token stops working at once. Other tokens of the user keep working.',
  })
  @ApiBearerAuth()
  @ApiCookieAuth('notelab_session')
  @ApiNoContentResponse()
  @ApiErrors(401)
  logout(@Auth() auth: AuthInfo, @Res({ passthrough: true }) res: Response): void {
    this.auth.logout(auth.token);
    if (this.options.authMode === 'cookie') res.setHeader('Set-Cookie', clearedSessionCookie);
  }
}
