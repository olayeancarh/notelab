import {
  type CanActivate,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../src/auth/auth.guard.js';
import { AcceptBody } from '../../src/common/body-reader.js';
import { ApiError, validationError } from '../../src/common/errors.js';

class DenyGuard implements CanActivate {
  canActivate(): boolean {
    throw new ApiError(401, 'A-41');
  }
}

/** Routes that exist only inside the tests. They never ship in the package (spec section 6). */
@Public()
@Controller('api/test')
export class TestController {
  @Get('boom')
  boom(): never {
    throw new Error('password=hunter2 must never reach a client');
  }

  @Get('invalid')
  invalid(): never {
    throw validationError([
      { field: 'title', id: 'A-50' },
      { field: 'category', id: 'A-55' },
    ]);
  }

  @Get('private')
  private(): never {
    throw new ApiError(401, 'A-41');
  }

  @Post('echo')
  @AcceptBody('json')
  @HttpCode(200)
  echo(@Req() req: Request): unknown {
    return req.body;
  }

  @Post('login')
  @AcceptBody('json', 'form')
  @HttpCode(200)
  login(@Req() req: Request): unknown {
    return req.body;
  }

  @Post('locked')
  @UseGuards(DenyGuard)
  @AcceptBody('json')
  locked(): void {
    return;
  }

  @Delete('gone')
  @HttpCode(204)
  gone(): void {
    return;
  }

  @Get('item/:id')
  getItem(): object {
    return { ok: true };
  }
  @Put('item/:id')
  putItem(): object {
    return { ok: true };
  }
  @Patch('item/:id')
  patchItem(): object {
    return { ok: true };
  }
  @Delete('item/:id')
  @HttpCode(204)
  deleteItem(): void {
    return;
  }
}
