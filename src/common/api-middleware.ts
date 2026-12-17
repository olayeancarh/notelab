import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { isApiPath, pathOf, sendError } from './errors.js';
import type { RouteTable } from './route-table.js';

/** The headers every API response has (5.3), and OPTIONS, which is never supported. */
export function apiHeaders(version: string, routes: RouteTable) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const path = pathOf(req);
    if (!isApiPath(path)) return next();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-NoteLab-Version', version);
    // Always a new id. A value sent by the client is ignored (contract D.3).
    res.setHeader('X-Request-Id', randomUUID());
    if (req.method === 'OPTIONS') {
      // Express would answer a known path itself with 200, so it is stopped here.
      // An unknown path goes on and ends as 404.
      const allow = routes.allowFor(path);
      if (allow) return sendError(res, 405, 'A-21', { allow });
    }
    next();
  };
}

/** One line per API request (10.2): method, path, status and duration. Nothing else. */
export function requestLog(write: (line: string) => void) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const path = pathOf(req);
    // Swagger's own files are not logged (contract D.3).
    if (!isApiPath(path) || path.startsWith('/api/docs')) return next();
    const started = performance.now();
    res.on('finish', () => {
      write(`${req.method} ${path} ${res.statusCode} ${Math.round(performance.now() - started)} ms`);
    });
    next();
  };
}
