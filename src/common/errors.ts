import type { Response } from 'express';
import { MESSAGES } from './messages.js';
import type { MessageId } from './messages-helpers.js';

export interface Detail {
  field: string;
  message: string;
}

/** An error that already knows its status and its message ID. The filter turns it into the response. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly messageId: MessageId,
    readonly details?: Detail[],
  ) {
    super(messageId);
  }
}

/** A 400 from a validation table (7.4, 8.6, 8.2): every problem in `details`, the first one in `message`. */
export function validationError(problems: { field: string; id: MessageId }[]): ApiError {
  const details = problems.map((p) => ({ field: p.field, message: MESSAGES[p.id] }));
  return new ApiError(400, problems[0].id, details);
}

const REASONS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  500: 'Internal Server Error',
};

/** The only place that writes an error body: section 5.4, and the special body of 5.6. */
export function sendError(
  res: Response,
  status: number,
  id: MessageId,
  options: { details?: Detail[]; allow?: string } = {},
): void {
  if (res.headersSent) return;
  res.status(status);
  if (status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
  if (options.allow) res.setHeader('Allow', options.allow);
  if (id === 'INVALID_JSON') {
    res.json({ code: 'INVALID_JSON', message: MESSAGES.INVALID_JSON });
    return;
  }
  const body: Record<string, unknown> = {
    statusCode: status,
    error: REASONS[status],
    message: MESSAGES[id],
    requestId: res.getHeader('X-Request-Id'),
  };
  if (options.details) body.details = options.details;
  res.json(body);
}

/** The request path without the query string. */
export function pathOf(req: { originalUrl: string }): string {
  return req.originalUrl.split('?')[0];
}

export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}
