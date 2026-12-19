import { MESSAGES } from '../src/common/messages.js';
import { connect } from 'node:net';
import { Agent, request as httpRequest, type ClientRequest } from 'node:http';
import request from 'supertest';
import { startApp, type Running } from './support/start-app.js';

let app: Running;
beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app.stop();
});

const api = () => request(app.base);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function expectHeaders(res: request.Response): void {
  expect(res.headers['cache-control']).toBe('no-store');
  expect(res.headers['x-notelab-version']).toBe('1.0.0');
  expect(res.headers['x-request-id']).toMatch(UUID);
}

function expectError(res: request.Response, status: number, error: string, message: string): void {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ statusCode: status, error, message, requestId: res.headers['x-request-id'] });
  expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
  expectHeaders(res);
}

describe('R-SYS-01 health', () => {
  it('R-SYS-01 returns name, status, version, authMode and tokenTtlSeconds', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      name: 'NoteLab',
      status: 'ok',
      version: '1.0.0',
      authMode: 'token',
      tokenTtlSeconds: 3600,
    });
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expectHeaders(res);
  });

  it('R-SYS-01 authMode and tokenTtlSeconds follow the start options', async () => {
    const other = await startApp({ authMode: 'cookie', tokenTtl: 10 });
    const res = await request(other.base).get('/api/health');
    await other.stop();
    expect(res.body).toMatchObject({ authMode: 'cookie', tokenTtlSeconds: 10 });
  });

  it('R-SYS-01 HEAD returns the headers and the Content-Length of GET, with no body (§5.3)', async () => {
    const get = await api().get('/api/health');
    const head = await api().head('/api/health');
    expect(head.status).toBe(200);
    expect(head.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(head.headers['content-length']).toBe(get.headers['content-length']);
    expect(head.text ?? '').toBe('');
    expectHeaders(head);
  });

  it('§5.3 HEAD of an error response mirrors the GET (401 with WWW-Authenticate)', async () => {
    const get = await api().get('/api/test/private');
    const head = await api().head('/api/test/private');
    expect(head.status).toBe(401);
    expect(head.headers['www-authenticate']).toBe('Bearer');
    expect(head.headers['content-length']).toBe(get.headers['content-length']);
    expect(head.text ?? '').toBe('');
  });
});

describe('R-SYS-02 unknown paths', () => {
  it('R-SYS-02 A-20 an unknown path gives 404 for every method', async () => {
    for (const method of ['get', 'post', 'put', 'patch', 'delete', 'head'] as const) {
      const res = await api()[method]('/api/nothing-here');
      if (method === 'head') expect(res.status).toBe(404);
      else expectError(res, 404, 'Not Found', 'Route not found.');
    }
  });

  it('R-SYS-02 /api itself is an unknown path', async () => {
    expectError(await api().get('/api'), 404, 'Not Found', 'Route not found.');
  });

  it('R-SYS-02 routing is case-sensitive and strict (contract D.3)', async () => {
    expectError(await api().get('/api/Health'), 404, 'Not Found', 'Route not found.');
    expectError(await api().get('/api/health/'), 404, 'Not Found', 'Route not found.');
    expectError(await api().get('/api/Docs'), 404, 'Not Found', 'Route not found.');
  });

  it('R-SYS-02 OPTIONS on an unknown path gives 404, not 405', async () => {
    expectError(await api().options('/api/nothing-here'), 404, 'Not Found', 'Route not found.');
  });

  it('R-SYS-02 a UI path that does not exist gives a real 404 page', async () => {
    const res = await api().get('/no-such-page.html');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
  });
});

describe('R-SYS-03 methods that are not allowed', () => {
  it('R-SYS-03 A-21 gives 405 with Allow in the order of 5.3', async () => {
    const res = await api().post('/api/health');
    expectError(res, 405, 'Method Not Allowed', 'Method not allowed.');
    expect(res.headers.allow).toBe('GET, HEAD');
    const item = await api().post('/api/test/item/abc');
    expect(item.status).toBe(405);
    expect(item.headers.allow).toBe('GET, HEAD, PUT, PATCH, DELETE');
    expect((await api().get('/api/test/echo')).headers.allow).toBe('POST');
  });

  it('R-SYS-03 every unsupported method gives 405', async () => {
    for (const method of ['post', 'put', 'patch', 'delete'] as const) {
      expect((await api()[method]('/api/health')).status).toBe(405);
    }
  });

  it('R-SYS-03 OPTIONS on a known path gives 405 with Allow, not the 200 Express would give', async () => {
    const res = await api().options('/api/health');
    expectError(res, 405, 'Method Not Allowed', 'Method not allowed.');
    expect(res.headers.allow).toBe('GET, HEAD');
  });

  it('R-SYS-03 HEAD on a path with no GET gives 405 and Allow does not list HEAD', async () => {
    const res = await api().head('/api/test/echo');
    expect(res.status).toBe(405);
    expect(res.headers.allow).toBe('POST');
  });

  it('R-SYS-03 the Swagger paths accept only GET and HEAD (contract D.3)', async () => {
    const page = await api().post('/api/docs');
    expect(page.status).toBe(405);
    expect(page.headers.allow).toBe('GET, HEAD');
    expect((await api().delete('/api/docs-json')).status).toBe(405);
    expect((await api().put('/api/docs/swagger-ui.css')).status).toBe(405);
  });

  it('R-SYS-03 the route table matches the routes Nest registered', async () => {
    // Every test route answers on its own method, so none of them is missing from the table.
    expect((await api().get('/api/test/item/123e4567-e89b-42d3-a456-426614174000')).status).toBe(200);
    expect((await api().put('/api/test/item/123e4567-e89b-42d3-a456-426614174000')).status).toBe(200);
    expect((await api().patch('/api/test/item/123e4567-e89b-42d3-a456-426614174000')).status).toBe(200);
    expect((await api().delete('/api/test/item/123e4567-e89b-42d3-a456-426614174000')).status).toBe(204);
  });
});

describe('R-SYS-04 unexpected errors', () => {
  it('R-SYS-04 A-22 a throwing route gives 500 with no detail, and the error is logged without the request', async () => {
    const written: string[] = [];
    const original = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    const res = await api().get('/api/test/boom').set('Authorization', 'Bearer top-secret-token');
    process.stderr.write = original;
    expectError(res, 500, 'Internal Server Error', 'Something went wrong on the server.');
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    const log = written.join('');
    expect(log).toContain('GET /api/test/boom failed');
    expect(log).not.toContain('top-secret-token');
  });
});

describe('§5.3 headers', () => {
  it('§5.3 every kind of response has the four headers', async () => {
    for (const res of [
      await api().get('/api/health'),
      await api().get('/api/nothing-here'),
      await api().post('/api/health'),
      await api().post('/api/test/echo').set('Content-Type', 'text/plain').send('x'),
      await api().delete('/api/test/gone'),
      await api().get('/api/docs-json'),
    ]) {
      expectHeaders(res);
    }
  });

  it('§5.3 X-Request-Id is new for every request and ignores a value sent by the client', async () => {
    const a = await api().get('/api/health').set('X-Request-Id', 'client-value');
    const b = await api().get('/api/health').set('X-Request-Id', 'client-value');
    expect(a.headers['x-request-id']).toMatch(UUID);
    expect(a.headers['x-request-id']).not.toBe('client-value');
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
  });

  it('§5.3 204 has no body and no Content-Type', async () => {
    const res = await api().delete('/api/test/gone');
    expect(res.status).toBe(204);
    expect(res.headers['content-type']).toBeUndefined();
    expect(res.text).toBe('');
  });

  it('§5.3 the Swagger page has the headers but keeps its own HTML Content-Type (contract D.3)', async () => {
    const page = await api().get('/api/docs');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toMatch(/^text\/html/);
    expectHeaders(page);
    expect((await api().get('/api/docs-json')).headers['content-type']).toMatch(/^application\/json/);
  });
});

describe('§5.4 the error body', () => {
  it('§5.4 has exactly statusCode, error, message and requestId, and no details unless validation', async () => {
    const res = await api().get('/api/nothing-here');
    expect(Object.keys(res.body).sort()).toEqual(['error', 'message', 'requestId', 'statusCode']);
    expect(res.body.requestId).toBe(res.headers['x-request-id']);
  });

  it('§5.4 a validation error lists every problem in details and repeats the first in message', async () => {
    const res = await api().get('/api/test/invalid');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Title is required.');
    expect(res.body.details).toEqual([
      { field: 'title', message: 'Title is required.' },
      { field: 'category', message: 'Category is required.' },
    ]);
  });
});

describe('§5.1 and §5.6 request bodies', () => {
  const echo = () => api().post('/api/test/echo');

  it('§5.6 INVALID_JSON malformed JSON returns exactly code and message, with the 5.3 headers', async () => {
    const res = await echo().set('Content-Type', 'application/json').send('{"title": ');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'INVALID_JSON', message: 'Request body is not valid JSON.' });
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expectHeaders(res);
  });

  it('A-11 valid JSON that is not an object gives 400', async () => {
    for (const body of ['[]', '"text"', '5', 'null']) {
      const res = await echo().set('Content-Type', 'application/json').send(body);
      expectError(res, 400, 'Bad Request', 'Request body must be a JSON object.');
    }
  });

  it('A-12 any other content type gives 415', async () => {
    const res = await echo().set('Content-Type', 'text/plain').send('hello');
    expectError(res, 415, 'Unsupported Media Type', 'Content-Type must be application/json.');
    expect((await echo().set('Content-Type', 'application/x-www-form-urlencoded').send('a=1')).status).toBe(
      415,
    );
  });

  it('A-14 a body over 200 KB gives 413 (by Content-Length)', async () => {
    const big = JSON.stringify({ text: 'a'.repeat(200 * 1024 + 10) });
    const res = await echo().set('Content-Type', 'application/json').send(big);
    expectError(res, 413, 'Payload Too Large', 'Request body is too large.');
  });

  it('A-14 a chunked body over 200 KB gives 413 (no Content-Length)', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        `${app.base}/api/test/echo`,
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      req.write('{"text":"');
      for (let i = 0; i < 3; i++) req.write('a'.repeat(100 * 1024));
      req.end('"}');
    });
    expect(status).toBe(413);
  });

  /** Sends a raw request and resolves with the answer as soon as it arrives. */
  function rawPost(
    declared: number,
    send: (req: ClientRequest) => void,
  ): Promise<{ status: number; connection: string | undefined; ms: number }> {
    return new Promise((resolve, reject) => {
      const started = Date.now();
      let answered = false;
      const req = httpRequest(
        `${app.base}/api/test/echo`,
        {
          method: 'POST',
          agent: new Agent({ keepAlive: true }),
          headers: { 'Content-Type': 'application/json', 'Content-Length': declared },
        },
        (res) => {
          answered = true;
          res.resume();
          resolve({
            status: res.statusCode ?? 0,
            connection: res.headers.connection,
            ms: Date.now() - started,
          });
          req.destroy();
        },
      );
      req.on('error', (error) => {
        if (!answered) reject(error);
      });
      send(req);
    });
  }

  it('A-14 a body over 5 MB is not read to the end: 413 with connection: close', async () => {
    // Declares 6 MB but stops after the cap plus 64 KB, so nothing is still being sent when the
    // server answers. That keeps Windows from resetting the connection before the 413 is read.
    const result = await rawPost(6 * 1024 * 1024, (req) =>
      req.write(Buffer.alloc(5 * 1024 * 1024 + 64 * 1024, 97)),
    );
    expect(result.status).toBe(413);
    expect(result.connection).toBe('close');
    expect(result.ms).toBeLessThan(1000); // the cap answered it, not the 2 s timeout
  });

  it('A-14 a client that stops sending after 100 KB of 300 KB still gets 413 with connection: close', async () => {
    const result = await rawPost(300 * 1024, (req) => req.write(Buffer.alloc(100 * 1024, 97)));
    expect(result.status).toBe(413);
    expect(result.connection).toBe('close');
    expect(result.ms).toBeLessThan(3000);
  });

  it('§5.1 a body just under the limit is accepted', async () => {
    const res = await echo()
      .set('Content-Type', 'application/json')
      .send({ text: 'a'.repeat(190 * 1024) });
    expect(res.status).toBe(200);
  });

  it('§5.1 a missing body counts as {}', async () => {
    const res = await echo();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });

  it('§5.1 application/json with a charset is accepted', async () => {
    const res = await echo().set('Content-Type', 'application/json; charset=utf-8').send('{"a":1}');
    expect(res.body).toEqual({ a: 1 });
  });

  it('§5.1 a route that accepts form data reads it, and still reads JSON', async () => {
    const form = await api()
      .post('/api/test/login')
      .type('form')
      .send({ email: 'a@b.test', password: 'x y' });
    expect(form.body).toEqual({ email: 'a@b.test', password: 'x y' });
    const json = await api().post('/api/test/login').send({ email: 'a@b.test' });
    expect(json.body).toEqual({ email: 'a@b.test' });
  });
});

describe('D.1 order of checks', () => {
  it('D.1 an unknown path with a bad body gives 404, not a body error', async () => {
    const res = await api().post('/api/nothing-here').set('Content-Type', 'text/plain').send('x');
    expect(res.status).toBe(404);
  });

  it('D.1 an unsupported method with a bad body gives 405', async () => {
    const res = await api().patch('/api/health').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(405);
  });

  it('D.1 not logged in wins over a wrong content type, a large body and invalid JSON', async () => {
    const locked = () => api().post('/api/test/locked');
    expect((await locked().set('Content-Type', 'text/plain').send('x')).status).toBe(401);
    expect((await locked().set('Content-Type', 'application/json').send('{bad')).status).toBe(401);
    expect(
      (
        await locked()
          .set('Content-Type', 'application/json')
          .send(Buffer.alloc(300 * 1024, 97))
      ).status,
    ).toBe(401);
  });

  it('D.1 a wrong content type with a bad body gives 415, not INVALID_JSON', async () => {
    const res = await api().post('/api/test/echo').set('Content-Type', 'text/plain').send('{bad');
    expect(res.status).toBe(415);
    expect(res.body.message).toBe('Content-Type must be application/json.');
  });

  it('D.1 a body that is too large wins over invalid JSON', async () => {
    const res = await api()
      .post('/api/test/echo')
      .set('Content-Type', 'application/json')
      .send('{bad' + 'a'.repeat(210 * 1024));
    expect(res.status).toBe(413);
  });

  it('D.1 invalid JSON wins over "not an object" because the JSON is read first', async () => {
    const res = await api().post('/api/test/echo').set('Content-Type', 'application/json').send('[1,');
    expect(res.body.code).toBe('INVALID_JSON');
  });
});

describe('§10.2 request log', () => {
  it('§10.2 writes one line per API request with method, path, status and milliseconds', async () => {
    const before = app.lines.length;
    await api().post('/api/health?secret=1');
    await api().get('/api/nothing-here');
    const lines = app.lines.slice(before);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^POST \/api\/health 405 \d+ ms$/);
    expect(lines[1]).toMatch(/^GET \/api\/nothing-here 404 \d+ ms$/);
  });

  it('§10.2 does not log Swagger files or UI files', async () => {
    const before = app.lines.length;
    await api().get('/api/docs');
    await api().get('/api/docs/swagger-ui.css');
    await api().get('/no-such-page.html');
    expect(app.lines.slice(before)).toEqual([]);
  });

  it('§10.2 never holds a header, token or body', async () => {
    const before = app.lines.length;
    await api().post('/api/test/echo').set('Authorization', 'Bearer abc123').send({ password: 'pw-123456' });
    const line = app.lines.slice(before).join('\n');
    expect(line).not.toMatch(/abc123|pw-123456|Bearer|password/);
  });

  it('§10.2 --quiet writes no request lines', async () => {
    const quiet = await startApp({ quiet: true });
    await request(quiet.base).get('/api/health');
    await quiet.stop();
    expect(quiet.lines).toEqual([]);
  });
});

describe('D.6 broken HTTP', () => {
  function rawRequest(payload: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect(app.port, '127.0.0.1');
      let data = '';
      socket.on('data', (chunk) => (data += chunk.toString()));
      socket.on('close', () => resolve(data));
      socket.on('error', reject);
      socket.write(payload);
    });
  }

  function expectBadRequest(raw: string): void {
    expect(raw.startsWith('HTTP/1.1 400 Bad Request\r\n')).toBe(true);
    expect(raw).not.toContain(' 431 ');
    const head = raw.split('\r\n\r\n')[0].toLowerCase();
    expect(head).toContain('content-type: application/json; charset=utf-8');
    expect(head).toContain('cache-control: no-store');
    expect(head).toContain('x-notelab-version: 1.0.0');
    const body = JSON.parse(raw.split('\r\n\r\n')[1]) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['error', 'message', 'requestId', 'statusCode']);
    expect(head).toContain(`x-request-id: ${String(body.requestId)}`);
    expect(body.message).toBe(MESSAGES['A-15']);
    expect(body.statusCode).toBe(400);
  }

  it('D.6 A-15 a broken request line gives 400 in the 5.4 shape', async () => {
    expectBadRequest(await rawRequest('NOT A REQUEST\r\n\r\n'));
  });

  it('D.6 A-15 a header section that is too large gives 400, never 431', async () => {
    expectBadRequest(
      await rawRequest(`GET /api/health HTTP/1.1\r\nHost: x\r\nX-Big: ${'a'.repeat(40_000)}\r\n\r\n`),
    );
  });

  it('D.6 the server keeps working after broken requests', async () => {
    expect((await api().get('/api/health')).status).toBe(200);
  });

  it('D.6 never writes to a destroyed socket', async () => {
    const { answerBrokenRequest } = await import('../src/common/client-error.js');
    const writes: string[] = [];
    const socket = (destroyed: boolean, writable: boolean) =>
      ({ destroyed, writable, end: (text: string) => writes.push(text) }) as never;
    answerBrokenRequest(socket(true, true), '1.0.0');
    answerBrokenRequest(socket(false, false), '1.0.0');
    expect(writes).toEqual([]);
    answerBrokenRequest(socket(false, true), '1.0.0');
    expect(writes).toHaveLength(1);
  });
});
