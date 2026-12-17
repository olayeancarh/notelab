import { createApp } from './app.js';
import { fill } from './common/messages-helpers.js';
import { MESSAGES } from './common/messages.js';
import { parseOptions, type Options } from './options.js';
import { shutdown } from './shutdown.js';
import { VERSION } from './version.js';

function fail(line: string): never {
  process.stderr.write(`${line}\n`);
  process.exit(1);
}

function startupLines(options: Options): string {
  const url = `http://127.0.0.1:${options.port}`;
  return [
    `NoteLab ${VERSION} (auth mode: ${options.authMode}, token lifetime: ${options.tokenTtl} s)`,
    `App:      ${url}`,
    `API docs: ${url}/api/docs`,
    `Health:   ${url}/api/health`,
    '',
  ].join('\n');
}

async function main(): Promise<void> {
  const command = parseOptions(process.argv.slice(2), process.env);
  if (command.kind === 'error') fail(command.line);
  if (command.kind === 'print') {
    process.stdout.write(command.text);
    return;
  }
  const { options } = command;

  try {
    const app = await createApp(options);
    await app.listen(options.port, '127.0.0.1');
    process.stdout.write(startupLines(options));

    let stopping = false;
    const stop = (): void => {
      if (stopping) return;
      stopping = true;
      void shutdown(app.getHttpServer(), () => app.close()).then(() => process.exit(0));
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE') fail(fill(MESSAGES['S-01'], { port: options.port }));
    fail(fill(MESSAGES['S-02'], { reason: error instanceof Error ? error.message : String(error) }));
  }
}

void main();
