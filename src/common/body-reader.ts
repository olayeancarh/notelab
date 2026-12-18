import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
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

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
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
    // The rest of the upload is read and thrown away before the answer is sent: answering while the
    // client is still sending makes it see a connection reset (ECONNRESET) instead of the 413.
    if (length > LIMITS.bodyMaxBytes) {
      await discardRest(req, res);
      throw new ApiError(413, 'A-14');
    }
    const text = await readText(req, res);

    // Step 6: the content.
    req.body = kind === 'form' ? Object.fromEntries(new URLSearchParams(text)) : parseJsonObject(text);
    return next.handle();
  }
}

/** How much of an oversized upload is read and thrown away, and for how long, before giving up. */
const DISCARD_MAX_BYTES = 5 * 1024 * 1024;
const DISCARD_TIMEOUT_MS = 2000;

/**
 * Reads and throws away the rest of the request, up to a cap and a time limit. Past either one the
 * connection is closed after the answer instead (Connection: close).
 */
function discardRest(req: Request, res: Response, alreadyRead = 0): Promise<void> {
  return new Promise((resolve) => {
    let size = alreadyRead;
    const finish = (complete: boolean) => {
      clearTimeout(timer);
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onGone);
      req.off('close', onGone);
      if (!complete) {
        res.setHeader('Connection', 'close');
        req.resume();
      }
      resolve();
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > DISCARD_MAX_BYTES) finish(false);
    };
    const onEnd = () => finish(true);
    const onGone = () => finish(true);
    const timer = setTimeout(() => finish(false), DISCARD_TIMEOUT_MS);
    if (req.readableEnded) return finish(true);
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onGone);
    req.on('close', onGone);
    req.resume();
  });
}

/** Reads the body. Without a Content-Length (chunked) the size is counted while reading. */
function readText(req: Request, res: Response): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      chunks.push(chunk);
      if (size > LIMITS.bodyMaxBytes) {
        cleanup();
        chunks.length = 0;
        void discardRest(req, res, size).then(() => reject(new ApiError(413, 'A-14')));
      }
    };
    const onEnd = () => {
      cleanup();
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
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
