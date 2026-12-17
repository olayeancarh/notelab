import { connect } from 'node:net';
import { shutdown } from '../src/shutdown.js';
import { startApp } from './support/start-app.js';

describe('§10.3 shutdown', () => {
  it('§10.3 shutdown() closes within 2 s with an idle keep-alive socket and a half-sent request open', async () => {
    const running = await startApp();
    const idle = connect(running.port, '127.0.0.1');
    await new Promise<void>((r) => idle.on('connect', r));
    idle.write('GET /api/health HTTP/1.1\r\nHost: x\r\n\r\n');
    const stuck = connect(running.port, '127.0.0.1');
    await new Promise<void>((r) => stuck.on('connect', r));
    stuck.write(
      'POST /api/test/echo HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{"ti',
    );
    await new Promise((r) => setTimeout(r, 100));
    idle.on('error', () => undefined);
    stuck.on('error', () => undefined);

    const ms = await shutdown(running.app.getHttpServer(), () => running.app.close());
    expect(ms).toBeLessThan(2000);
  });
});
