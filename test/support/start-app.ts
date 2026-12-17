import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApp, type AppOverrides } from '../../src/app.js';
import type { Options } from '../../src/options.js';
import { TestController } from './test-controllers.js';

export interface Running {
  app: NestExpressApplication;
  base: string;
  port: number;
  /** Request log lines, in order. */
  lines: string[];
  stop: () => Promise<void>;
}

/** Starts the real app on a free port. Every test file gets its own app and its own data. */
export async function startApp(
  options: Partial<Options> = {},
  overrides: AppOverrides = {},
): Promise<Running> {
  const lines: string[] = [];
  const app = await createApp(
    { port: 0, authMode: 'token', tokenTtl: 3600, quiet: false, ...options },
    { log: (line) => lines.push(line), controllers: [TestController], ...overrides },
  );
  await app.listen(0, '127.0.0.1');
  const server = app.getHttpServer();
  const port = (server.address() as AddressInfo).port;
  return {
    app,
    base: `http://127.0.0.1:${port}`,
    port,
    lines,
    stop: async () => {
      server.closeAllConnections();
      await app.close();
    },
  };
}
