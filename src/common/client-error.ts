import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { MESSAGES } from './messages.js';

/**
 * Spec D.6. When Node rejects a request before any route runs (a broken request line, a header
 * section that is too large) no Nest code runs, so this is the one place that writes an HTTP
 * response by hand. It answers 400 in the shape of 5.4 with the headers of 5.3, never 431.
 */
export function answerBrokenRequest(socket: Duplex, version: string): void {
  // A socket that is already closed cannot be written to.
  if (socket.destroyed || !socket.writable) return;
  const requestId = randomUUID();
  const body = JSON.stringify({
    statusCode: 400,
    error: 'Bad Request',
    message: MESSAGES['A-15'],
    requestId,
  });
  socket.end(
    [
      'HTTP/1.1 400 Bad Request',
      'Content-Type: application/json; charset=utf-8',
      `Content-Length: ${Buffer.byteLength(body)}`,
      'Cache-Control: no-store',
      `X-NoteLab-Version: ${version}`,
      `X-Request-Id: ${requestId}`,
      'Connection: close',
      '',
      body,
    ].join('\r\n'),
  );
}

export function handleBrokenRequests(server: Server, version: string): void {
  server.on('clientError', (_error, socket) => answerBrokenRequest(socket, version));
}
