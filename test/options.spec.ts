import { HELP_TEXT, parseOptions } from '../src/options.js';
import { VERSION } from '../src/version.js';
import { startFailureLine } from '../src/start-error.js';

const run = (argv: string[], env: NodeJS.ProcessEnv = {}) => parseOptions(argv, env);

describe('§3.2 options and environment', () => {
  it('uses the defaults', () => {
    expect(run([])).toEqual({
      kind: 'run',
      options: { port: 5600, authMode: 'token', tokenTtl: 3600, quiet: false },
    });
  });

  it('reads the environment variables', () => {
    const env = {
      NOTELAB_PORT: '5700',
      NOTELAB_AUTH_MODE: 'cookie',
      NOTELAB_TOKEN_TTL: '10',
      NOTELAB_QUIET: 'true',
    };
    expect(run([], env)).toEqual({
      kind: 'run',
      options: { port: 5700, authMode: 'cookie', tokenTtl: 10, quiet: true },
    });
  });

  it('a command-line option wins over its environment variable', () => {
    const result = run(['--port', '5800', '--auth-mode', 'token'], {
      NOTELAB_PORT: '5700',
      NOTELAB_AUTH_MODE: 'cookie',
    });
    expect(result).toMatchObject({ kind: 'run', options: { port: 5800, authMode: 'token' } });
  });

  it('an empty environment variable counts as not set', () => {
    expect(run([], { NOTELAB_PORT: '', NOTELAB_AUTH_MODE: '', NOTELAB_TOKEN_TTL: '' })).toMatchObject({
      kind: 'run',
    });
  });

  it('NOTELAB_QUIET is on only when it is exactly "true" (contract D.5)', () => {
    for (const value of ['yes', '1', 'TRUE', 'false', '']) {
      expect(run([], { NOTELAB_QUIET: value })).toMatchObject({ options: { quiet: false } });
    }
    expect(run(['--quiet'])).toMatchObject({ options: { quiet: true } });
  });

  it('--help prints exactly the help text and --version only the version (contract D.5)', () => {
    expect(run(['--help'])).toEqual({ kind: 'print', text: HELP_TEXT });
    expect(run(['--version'])).toEqual({ kind: 'print', text: `${VERSION}\n` });
    expect(HELP_TEXT.startsWith('Usage: notelab [options]\n\nOptions:\n  --port <number>         Port')).toBe(
      true,
    );
  });
});

describe('S-03 S-04 S-05 S-06 invalid options', () => {
  it('S-03 a bad port gives the S-03 line, from the command line and from the environment', () => {
    const line = 'Invalid value for --port: "70000". Use a whole number from 1 to 65535.';
    expect(run(['--port', '70000'])).toEqual({ kind: 'error', line });
    expect(run([], { NOTELAB_PORT: '70000' })).toEqual({ kind: 'error', line });
    for (const bad of ['0', 'abc', '-1', '5600.5', '']) {
      expect(run(['--port', bad])).toMatchObject({ kind: 'error' });
    }
  });

  it('S-04 a bad auth mode gives the S-04 line', () => {
    expect(run(['--auth-mode', 'cookies'])).toEqual({
      kind: 'error',
      line: 'Invalid value for --auth-mode: "cookies". Use token or cookie.',
    });
  });

  it('S-05 a bad token lifetime gives the S-05 line', () => {
    const line = 'Invalid value for --token-ttl: "9". Use a whole number from 10 to 86400.';
    expect(run(['--token-ttl', '9'])).toEqual({ kind: 'error', line });
    expect(run(['--token-ttl', '86401'])).toMatchObject({ kind: 'error' });
    expect(run(['--token-ttl', '10'])).toMatchObject({ kind: 'run' });
    expect(run(['--token-ttl', '86400'])).toMatchObject({ kind: 'run' });
  });

  it('S-06 an unknown option gives the S-06 line', () => {
    expect(run(['--colour'])).toEqual({
      kind: 'error',
      line: 'Unknown option "--colour". Run notelab --help to see the options.',
    });
    expect(run(['extra'])).toMatchObject({
      kind: 'error',
      line: expect.stringContaining('Unknown option "extra"'),
    });
  });

  it('S-03 a missing value is an invalid value', () => {
    expect(run(['--port'])).toEqual({
      kind: 'error',
      line: 'Invalid value for --port: "". Use a whole number from 1 to 65535.',
    });
  });
});

describe('startup failures', () => {
  it('S-01 a port that is in use is named in the line', () => {
    const error = Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });
    expect(startFailureLine(error, 5600)).toBe(
      'Port 5600 is already in use. Stop the other program or start NoteLab with --port.',
    );
  });

  it('S-02 any other start error gives the reason, and a value that is not an Error is printed as text', () => {
    expect(startFailureLine(new Error('listen EACCES: permission denied'), 80)).toBe(
      'NoteLab could not start: listen EACCES: permission denied',
    );
    expect(startFailureLine('boom', 80)).toBe('NoteLab could not start: boom');
  });
});
