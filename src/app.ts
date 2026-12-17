import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter, type NestExpressApplication } from '@nestjs/platform-express';
import express from 'express';
import { AppModule } from './app.module.js';
import { apiHeaders, requestLog } from './common/api-middleware.js';
import { handleBrokenRequests } from './common/client-error.js';
import { type Clock, systemClock } from './common/clock.js';
import { ErrorFilter } from './common/error.filter.js';
import { RouteTable } from './common/route-table.js';
import { setupSwagger } from './docs/swagger.js';
import { AuthController } from './auth/auth.controller.js';
import { HealthController } from './health/health.controller.js';
import { NotesController } from './notes/notes.controller.js';
import { UsersController } from './users/users.controller.js';
import type { Options } from './options.js';
import { VERSION } from './version.js';

export interface AppOverrides {
  /** Extra controllers. Tests use this for routes that must not exist in the package. */
  controllers?: Type[];
  /** Where request log lines go. Default: standard output. */
  log?: (line: string) => void;
  /** The time source. Tests replace it to make tokens expire without waiting. */
  clock?: Clock;
  /** The folder of the built UI. Default: ui/dist inside the package. */
  uiDir?: string;
}

const DEFAULT_UI_DIR = fileURLToPath(new URL('../ui/dist', import.meta.url));

/** Builds the app. It does not listen: the CLI and the tests do that. */
export async function createApp(
  options: Options,
  overrides: AppOverrides = {},
): Promise<NestExpressApplication> {
  const controllers: Type[] = [
    HealthController,
    AuthController,
    UsersController,
    NotesController,
    ...(overrides.controllers ?? []),
  ];
  const routes = new RouteTable(controllers);
  const uiDir = overrides.uiDir ?? DEFAULT_UI_DIR;

  // The Express instance is made first and handed to Nest: routing settings changed after
  // NestFactory.create have no effect, because Express has already built its router (contract D.14).
  const server = express();
  server.set('etag', false);
  server.set('strict routing', true);
  server.set('case sensitive routing', true);
  server.disable('x-powered-by');
  if (!options.quiet) server.use(requestLog(overrides.log ?? ((line) => process.stdout.write(`${line}\n`))));
  server.use(apiHeaders(VERSION, routes));
  server.use(express.static(uiDir, { etag: false, redirect: false }));

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(options, controllers, overrides.clock ?? systemClock),
    new ExpressAdapter(server),
    { bodyParser: false, logger: false },
  );
  app.useGlobalFilters(new ErrorFilter(routes, readNotFoundPage(uiDir)));
  setupSwagger(app);
  await app.init();
  handleBrokenRequests(app.getHttpServer(), VERSION);
  return app;
}

function readNotFoundPage(uiDir: string): string {
  try {
    return readFileSync(`${uiDir}/404.html`, 'utf8');
  } catch {
    return 'Not found';
  }
}
