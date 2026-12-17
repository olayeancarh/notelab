import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';

// These tests start the real command (bin/notelab.js, built by `npm run build` before the tests).
const posixOnly = process.platform === 'win32' ? it.skip : it;

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port;
      server.close(() => resolve(port));
    });
  });
}

interface Command {
  child: ChildProcess;
  stdout: () => string;
  stderr: () => string;
  exited: Promise<number | null>;
}

function run(args: string[], env: Record<string, string> = {}): Command {
  const child = spawn(process.execPath, ['bin/notelab.js', ...args], {
    env: { ...process.env, NOTELAB_PORT: '', NOTELAB_QUIET: '', ...env },
  });
  let out = '';
  let err = '';
  child.stdout?.on('data', (d: Buffer) => (out += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (err += d.toString()));
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  return { child, stdout: () => out, stderr: () => err, exited };
}

async function until(check: () => boolean, ms = 15000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 25));
  }
}

const running: Command[] = [];
afterEach(() => {
  for (const c of running.splice(0)) c.child.kill();
});

async function start(args: string[], env: Record<string, string> = {}): Promise<Command> {
  const command = run(args, env);
  running.push(command);
  await until(() => command.stdout().includes('Health:'));
  return command;
}

describe('§10.1 startup', () => {
  it('§10.1 prints exactly the four startup lines', async () => {
    const port = await freePort();
    const command = await start(['--port', String(port)]);
    expect(command.stdout()).toBe(
      [
        'NoteLab 1.0.0 (auth mode: token, token lifetime: 3600 s)',
        `App:      http://127.0.0.1:${port}`,
        `API docs: http://127.0.0.1:${port}/api/docs`,
        `Health:   http://127.0.0.1:${port}/api/health`,
        '',
      ].join('\n'),
    );
  });

  it('§3.2 the options and the environment variables change the startup line and the health route', async () => {
    const port = await freePort();
    const command = await start([], {
      NOTELAB_PORT: String(port),
      NOTELAB_AUTH_MODE: 'cookie',
      NOTELAB_TOKEN_TTL: '120',
    });
    expect(command.stdout().split('\n')[0]).toBe('NoteLab 1.0.0 (auth mode: cookie, token lifetime: 120 s)');
    const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
    expect(health).toMatchObject({ authMode: 'cookie', tokenTtlSeconds: 120 });
  });

  it('§10.2 the real command writes one request line per API request, and --quiet writes none', async () => {
    const port = await freePort();
    const command = await start(['--port', String(port)]);
    await fetch(`http://127.0.0.1:${port}/api/health`);
    await until(() => /GET \/api\/health 200 \d+ ms\n$/.test(command.stdout()));

    const quietPort = await freePort();
    const quiet = await start(['--port', String(quietPort), '--quiet']);
    await fetch(`http://127.0.0.1:${quietPort}/api/health`);
    await new Promise((r) => setTimeout(r, 200));
    expect(quiet.stdout().split('\n')).toHaveLength(5);
  });

  it('S-01 a port that is in use exits with code 1 and prints S-01', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const port = (blocker.address() as { port: number }).port;
    const command = run(['--port', String(port)]);
    const code = await command.exited;
    blocker.close();
    expect(code).toBe(1);
    expect(command.stderr()).toBe(
      `Port ${port} is already in use. Stop the other program or start NoteLab with --port.\n`,
    );
    expect(command.stdout()).toBe('');
  });

  it('S-03 S-04 S-05 S-06 an invalid value or option exits with code 1 and one line', async () => {
    const cases: [string[], string][] = [
      [['--port', 'abc'], 'Invalid value for --port: "abc". Use a whole number from 1 to 65535.'],
      [['--auth-mode', 'cookies'], 'Invalid value for --auth-mode: "cookies". Use token or cookie.'],
      [['--token-ttl', '5'], 'Invalid value for --token-ttl: "5". Use a whole number from 10 to 86400.'],
      [['--nope'], 'Unknown option "--nope". Run notelab --help to see the options.'],
    ];
    for (const [args, line] of cases) {
      const command = run(args);
      expect(await command.exited).toBe(1);
      expect(command.stderr()).toBe(`${line}\n`);
    }
  });

  it('§3.2 --help prints the help text and --version only the version, both with exit code 0', async () => {
    const help = run(['--help']);
    expect(await help.exited).toBe(0);
    expect(help.stdout()).toContain('Usage: notelab [options]');
    const version = run(['--version']);
    expect(await version.exited).toBe(0);
    expect(version.stdout()).toBe('1.0.0\n');
  });
});

describe('§10.3 stopping the real process', () => {
  posixOnly.each(['SIGTERM', 'SIGINT'] as const)(
    '§10.3 %s exits with code 0 within 2 s with a connection open',
    async (signal) => {
      const port = await freePort();
      const command = await start(['--port', String(port)]);
      const socket = (await import('node:net')).connect(port, '127.0.0.1');
      await new Promise<void>((r) => socket.on('connect', r));
      socket.write('POST /api/health HTTP/1.1\r\nHost: x\r\nContent-Length: 50\r\n\r\n{"ti');
      socket.on('error', () => undefined);
      const started = Date.now();
      command.child.kill(signal);
      expect(await command.exited).toBe(0);
      expect(Date.now() - started).toBeLessThan(2000);
    },
  );
});
