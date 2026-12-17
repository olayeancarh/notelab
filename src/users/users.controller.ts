import { Controller, Delete, Get, HttpCode, Patch, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Auth } from '../auth/auth.guard.js';
import type { AuthInfo } from '../auth/auth.service.js';
import { UpdateNameDoc, UserDoc } from '../auth/docs.js';
import { validateName } from '../auth/validate.js';
import { AcceptBody } from '../common/body-reader.js';
import { ApiError } from '../common/errors.js';
import { ApiErrors } from '../common/swagger.js';
import { publicUser, Store } from '../store/store.js';

@ApiTags('Users')
@ApiBearerAuth()
@ApiCookieAuth('notelab_session')
@Controller('api/users/me')
export class UsersController {
  constructor(private readonly store: Store) {}

  @Get()
  @ApiOperation({ summary: 'The logged-in user' })
  @ApiOkResponse({ type: UserDoc })
  @ApiErrors(401)
  me(@Auth() auth: AuthInfo): unknown {
    return publicUser(auth.user);
  }

  @Patch()
  @AcceptBody('json')
  @ApiOperation({ summary: 'Change the name. Email and password cannot be changed.' })
  @ApiBody({ type: UpdateNameDoc })
  @ApiOkResponse({ type: UserDoc })
  @ApiErrors(400, 401, 413, 415)
  rename(@Auth() auth: AuthInfo, @Req() req: Request): unknown {
    if (!('name' in req.body)) throw new ApiError(400, 'A-38');
    auth.user.name = validateName(req.body);
    return publicUser(auth.user);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the account, all notes and all tokens of the user, at once.' })
  @ApiNoContentResponse()
  @ApiErrors(401)
  remove(@Auth() auth: AuthInfo): void {
    this.store.removeUser(auth.user.id);
  }
}
