import 'reflect-metadata';
import type { Type } from '@nestjs/common';

// Nest stores the path and the HTTP method of each handler as metadata under these keys.
const PATH_METADATA = 'path';
const METHOD_METADATA = 'method';
const METHOD_NAMES = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'ALL', 'OPTIONS', 'HEAD'];

// 5.3: the Allow header lists methods in this order.
const ALLOW_ORDER = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];

interface Row {
  pattern: RegExp;
  methods: Set<string>;
}

/**
 * Which methods each known path supports. Express and Nest answer an unsupported method with
 * "no route", so the error filter asks this table whether the path exists (405) or not (404).
 * The table is read from the controllers' own decorators, so it cannot drift from the real routes.
 */
export class RouteTable {
  private readonly rows: Row[] = [];

  constructor(controllers: Type[]) {
    for (const controller of controllers) this.addController(controller);
    // Swagger registers these itself (contract D.3: GET and HEAD only).
    this.add('/api/docs-json', 'GET');
    this.rows.push({ pattern: /^\/api\/docs(\/.*)?$/, methods: new Set(['GET']) });
  }

  /** The value of the Allow header for a known path, or undefined for an unknown path. */
  allowFor(path: string): string | undefined {
    const row = this.rows.find((r) => r.pattern.test(path));
    if (!row) return undefined;
    const methods = new Set(row.methods);
    if (methods.has('GET')) methods.add('HEAD');
    return ALLOW_ORDER.filter((m) => methods.has(m)).join(', ');
  }

  private addController(controller: Type): void {
    const prefix = Reflect.getMetadata(PATH_METADATA, controller) as string;
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = controller.prototype[name] as object;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
      if (method === undefined) continue;
      const subPath = Reflect.getMetadata(PATH_METADATA, handler) as string;
      this.add(`/${prefix}/${subPath}`, METHOD_NAMES[method]);
    }
  }

  private add(template: string, method: string): void {
    const clean = template.split('/').filter(Boolean).join('/');
    const source = clean
      .split('/')
      .map((part) => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      .join('/');
    const pattern = new RegExp(`^/${source}$`);
    const existing = this.rows.find((r) => r.pattern.source === pattern.source);
    if (existing) existing.methods.add(method);
    else this.rows.push({ pattern, methods: new Set([method]) });
  }
}
