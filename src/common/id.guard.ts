import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ApiError } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Step 3 of contract D.1: after the login check, before the body is read. */
@Injectable()
export class IdGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const id = context.switchToHttp().getRequest<Request>().params.id as string | undefined;
    if (id !== undefined && !UUID.test(id)) throw new ApiError(400, 'A-60');
    return true;
  }
}
