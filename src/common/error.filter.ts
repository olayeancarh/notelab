import { type ArgumentsHost, Catch, type ExceptionFilter, NotFoundException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError, isApiPath, pathOf, sendError } from './errors.js';
import type { RouteTable } from './route-table.js';

/**
 * Every error in the app ends here, so the error body is built in one place (5.4).
 * Nest throws NotFoundException when no route matches: that is where 404 and 405 are decided.
 */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  constructor(
    private readonly routes: RouteTable,
    private readonly notFoundPage: string,
  ) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();
    // The client has gone (for example it hung up in the middle of its body): nobody to answer.
    if (res.socket?.destroyed) return;

    if (error instanceof ApiError) {
      sendError(res, error.status, error.messageId, { details: error.details });
    } else if (error instanceof NotFoundException) {
      this.noRoute(req, res);
    } else {
      process.stderr.write(`${req.method} ${pathOf(req)} failed: ${describe(error)}\n`);
      sendError(res, 500, 'A-22');
    }
  }

  private noRoute(req: Request, res: Response): void {
    const path = pathOf(req);
    if (!isApiPath(path)) {
      res.status(404).type('html').send(this.notFoundPage);
      return;
    }
    const allow = this.routes.allowFor(path);
    if (allow) sendError(res, 405, 'A-21', { allow });
    else sendError(res, 404, 'A-20');
  }
}

// Only the error's own name, message and stack. Never the request: it may hold passwords or tokens.
function describe(error: unknown): string {
  return error instanceof Error ? (error.stack ?? `${error.name}: ${error.message}`) : String(error);
}
