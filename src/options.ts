import { parseArgs } from 'node:util';
import { fill, type MessageId } from './common/messages-helpers.js';
import { MESSAGES } from './common/messages.js';
import { VERSION } from './version.js';

export type AuthMode = 'token' | 'cookie';

export interface Options {
  port: number;
  authMode: AuthMode;
  tokenTtl: number;
  quiet: boolean;
}

export type ParsedCommand =
  { kind: 'run'; options: Options } | { kind: 'print'; text: string } | { kind: 'error'; line: string };

export const HELP_TEXT = `Usage: notelab [options]

Options:
  --port <number>         Port to listen on (default 5600)
  --auth-mode <mode>      token or cookie (default token)
  --token-ttl <seconds>   Token life, 10 to 86400 (default 3600)
  --quiet                 Do not print request log lines
  --help                  Show this help
  --version               Show the version
`;

const DEFAULTS: Options = { port: 5600, authMode: 'token', tokenTtl: 3600, quiet: false };

function wholeNumber(value: string, min: number, max: number): number | undefined {
  if (!/^[0-9]+$/.test(value)) return undefined;
  const n = Number(value);
  return n >= min && n <= max ? n : undefined;
}

function message(id: MessageId, values: Record<string, string>): string {
  return fill(MESSAGES[id], values);
}

/** Turns the command line and the environment into the options, or into the one line to print. */
export function parseOptions(argv: string[], env: NodeJS.ProcessEnv): ParsedCommand {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        port: { type: 'string' },
        'auth-mode': { type: 'string' },
        'token-ttl': { type: 'string' },
        quiet: { type: 'boolean' },
        help: { type: 'boolean' },
        version: { type: 'boolean' },
      },
    }));
  } catch (error) {
    const text = String((error as { message?: unknown }).message ?? '');
    const missing = text.match(/Option '--([a-z-]+)(?: <value>)?' argument missing/);
    if (missing) return invalidValue(missing[1], '');
    const option = text.match(/'([^']+)'/)?.[1] ?? argv[0] ?? '';
    return { kind: 'error', line: message('S-06', { option }) };
  }

  if (values.help) return { kind: 'print', text: HELP_TEXT };
  if (values.version) return { kind: 'print', text: `${VERSION}\n` };

  // A command-line option wins over its environment variable.
  // An empty environment variable counts as not set.
  const port = values.port ?? (env.NOTELAB_PORT || undefined);
  const authMode = values['auth-mode'] ?? (env.NOTELAB_AUTH_MODE || undefined);
  const tokenTtl = values['token-ttl'] ?? (env.NOTELAB_TOKEN_TTL || undefined);
  const options: Options = { ...DEFAULTS, quiet: values.quiet === true || env.NOTELAB_QUIET === 'true' };

  if (port !== undefined) {
    const n = wholeNumber(port, 1, 65535);
    if (n === undefined) return invalidValue('port', port);
    options.port = n;
  }
  if (authMode !== undefined) {
    if (authMode !== 'token' && authMode !== 'cookie') return invalidValue('auth-mode', authMode);
    options.authMode = authMode;
  }
  if (tokenTtl !== undefined) {
    const n = wholeNumber(tokenTtl, 10, 86400);
    if (n === undefined) return invalidValue('token-ttl', tokenTtl);
    options.tokenTtl = n;
  }
  return { kind: 'run', options };
}

function invalidValue(option: string, value: string): ParsedCommand {
  const id: MessageId = option === 'port' ? 'S-03' : option === 'auth-mode' ? 'S-04' : 'S-05';
  return { kind: 'error', line: message(id, { value }) };
}
