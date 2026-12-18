import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { ApiError } from './errors.js';
import { LIMITS } from './limits.js';

export type BodyKind = 'json' | 'form';

const BODY_KINDS = 'bodyKinds';
const MIME: Record<BodyKind, string> = {
  json: 'application/json',
  form: 'application/x-www-form-urlencoded',
};

/** Marks a handler that has a request body, and says which content types it accepts (5.1). */
export const AcceptBody = (...kinds: BodyKind[]) => SetMetadata(BODY_KINDS, kinds);

/**
 * Reads the request body ourselves instead of using Nest's body parser, so that the answers to a
 * bad body are ours: 415, 413, the special INVALID_JSON body and A-11. It runs as an interceptor,
 * which means after the login check and before the field checks (contract D.1, steps 4 to 6).
 */
@Injectable()
export class BodyReader implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const kinds = this.reflector.get<BodyKind[] | undefined>(BODY_KINDS, context.getHandler());
    if (!kinds) return next.handle();

    const req = context.switchToHttp().getRequest<Request>();
    const length = Number(req.headers['content-length'] ?? 0);
    const hasBody = length > 0 || req.headers['transfer-encoding'] !== undefined;

    if (!hasBody) {
      req.body = {}; // A missing body counts as {}
      return next.handle();
    }

    // Step 4: the content type. The body is thrown away, not read.
    const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    const kind = kinds.find((k) => MIME[k] === type);
    if (!kind) {
      req.resume();
      throw new ApiError(415, 'A-12');
    }

    // Step 5: the size. A declared size over the limit is refused without keeping any of it.
    // The rest of the upload is read and thrown away: closing the socket while the client is still
    // sending makes the client see a connection reset instead of the 413.
    if (length > LIMITS.bodyMaxBytes) {
      req.resume();
      throw new ApiError(413, 'A-14');
    }
    const text = await readText(req);

    // Step 6: the content.
    req.body = kind === 'form' ? Object.fromEntries(new URLSearchParams(text)) : parseJsonObject(text);
    return next.handle();
  }
}

/** Reads the body. Without a Content-Length (chunked) the size is counted while reading. */
function readText(req: Request): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > LIMITS.bodyMaxBytes) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () =>
      tooLarge ? reject(new ApiError(413, 'A-14')) : resolve(Buffer.concat(chunks).toString('utf8')),
    );
    req.on('error', reject);
  });
}

function parseJsonObject(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'INVALID_JSON');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ApiError(400, 'A-11');
  return value as Record<string, unknown>;
}
