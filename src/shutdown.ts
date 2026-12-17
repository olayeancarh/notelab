import type { Server } from 'node:http';

/** Closes the server and every open connection, and says how many milliseconds it took. */
export async function shutdown(server: Server, close: () => Promise<void>): Promise<number> {
  const started = Date.now();
  const closing = close();
  // Keep-alive and half-sent requests would hold server.close() open for a long time.
  server.closeAllConnections();
  await closing;
  return Date.now() - started;
}
