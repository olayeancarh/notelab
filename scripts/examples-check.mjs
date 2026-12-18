// Runs every example of docs/api-examples.md against real servers and compares the status code
// and the shape of the body. Run: npm run check:examples
//
// The document has this form, and nothing else is read from it:
//   <!-- mode: token -->  or  <!-- mode: cookie -->     which server the next examples use
//   a ```bash block with one curl command                the request
//   a line  Response `201`:  and a ```json block         the status and an example body
//   <!-- save: NAME=path.in.the.body -->                 keeps a value for later examples ($NAME)
// An answer with no ```json block must have an empty body.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';

const document = readFileSync('docs/api-examples.md', 'utf8').replace(/\r/g, '');

async function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(authMode) {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ['bin/notelab.js', '--port', String(port), '--auth-mode', authMode, '--quiet'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let stderr = '';
  let exited = false;
  child.stderr.on('data', (chunk) => (stderr += chunk));
  child.once('exit', () => (exited = true));
  const deadline = Date.now() + 30_000;
  while (!exited && Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${port}/api/health`);
      return { port, child };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  child.kill();
  throw new Error(
    `the ${authMode} server did not start${exited ? ' (it exited)' : ' within 30 seconds'}: ${stderr.trim() || 'no output on stderr'}`,
  );
}

// ---- reading the document ----

function readExamples() {
  const examples = [];
  let mode = 'token';
  const pattern =
    /<!-- mode: (token|cookie) -->|```bash\n([\s\S]*?)```\s*\nResponse `(\d{3})`[^\n]*\n\s*(?:```json\n([\s\S]*?)```)?|<!-- save: ([^>]*?) -->/g;
  for (const match of document.matchAll(pattern)) {
    if (match[1]) mode = match[1];
    else if (match[2] !== undefined)
      examples.push({ mode, command: match[2], status: Number(match[3]), body: match[4], save: [] });
    else
      examples[examples.length - 1].save.push(...match[5].split(',').map((pair) => pair.trim().split('=')));
  }
  return examples;
}

// ---- running a curl command with fetch ----

function words(text) {
  const result = [];
  let current = '';
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      started = true;
      const end = text.indexOf(c, i + 1);
      current += text.slice(i + 1, end);
      i = end;
    } else if (/\s/.test(c)) {
      if (started) result.push(current);
      current = '';
      started = false;
    } else {
      current += c;
      started = true;
    }
  }
  if (started) result.push(current);
  return result;
}

function parseCurl(command, variables, ports) {
  let text = command.replace(/\\\n/g, ' ').replace(/\$(\w+)/g, (_, name) => variables[name] ?? `$${name}`);
  for (const [documented, actual] of Object.entries(ports))
    text = text.replaceAll(`127.0.0.1:${documented}`, `127.0.0.1:${actual}`);
  const args = words(text);
  const request = {
    method: undefined,
    headers: {},
    body: undefined,
    jarIn: undefined,
    jarOut: undefined,
    url: undefined,
  };
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-X') request.method = args[++i];
    else if (arg === '-H') {
      const [name, ...value] = args[++i].split(':');
      request.headers[name.trim()] = value.join(':').trim();
    } else if (arg === '-d') request.body = args[++i];
    else if (arg === '-b') request.jarIn = args[++i];
    else if (arg === '-c') request.jarOut = args[++i];
    else if (arg === '-s' || arg === '-i') continue;
    else request.url = arg;
  }
  if (
    request.body !== undefined &&
    !Object.keys(request.headers).some((h) => h.toLowerCase() === 'content-type')
  ) {
    request.headers['Content-Type'] = 'application/x-www-form-urlencoded'; // what curl does with -d
  }
  request.method ??= request.body === undefined ? 'GET' : 'POST';
  return request;
}

// ---- comparing ----

function kind(value) {
  return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

/** Returns a list of differences between the documented body and the real one. */
function compareShape(documented, actual, path = 'body') {
  if (kind(documented) !== kind(actual))
    return [`${path}: expected ${kind(documented)}, got ${kind(actual)}`];
  if (kind(documented) === 'array') {
    if (documented.length === 0) return [];
    return actual.flatMap((item, i) => compareShape(documented[0], item, `${path}[${i}]`));
  }
  if (kind(documented) === 'object') {
    const missing = Object.keys(documented)
      .filter((key) => !(key in actual))
      .map((key) => `${path}.${key}: missing`);
    const extra = Object.keys(actual)
      .filter((key) => !(key in documented))
      .map((key) => `${path}.${key}: not in the example`);
    const nested = Object.keys(documented)
      .filter((key) => key in actual)
      .flatMap((key) => compareShape(documented[key], actual[key], `${path}.${key}`));
    return [...missing, ...extra, ...nested];
  }
  return [];
}

// ---- main ----

const examples = readExamples();
const servers = { token: await startServer('token') };
try {
  servers.cookie = await startServer('cookie');
} catch (error) {
  servers.token.child.kill();
  throw error;
}
const ports = { 5600: servers.token.port, 5601: servers.cookie.port };
const variables = {};
const jars = {};
let failed = 0;

try {
  for (const example of examples) {
    const request = parseCurl(example.command, variables, ports);
    const title = `${request.method} ${new URL(request.url).pathname}`;
    const headers = { ...request.headers };
    if (request.jarIn && jars[request.jarIn]) headers.Cookie = jars[request.jarIn];

    const response = await fetch(request.url, { method: request.method, headers, body: request.body });
    const text = await response.text();
    const problems = [];
    if (response.status !== example.status)
      problems.push(`status ${response.status}, the example says ${example.status}`);

    let body;
    if (example.body === undefined) {
      if (text !== '') problems.push('the example has no body, but the answer has one');
    } else {
      try {
        body = JSON.parse(text);
        problems.push(...compareShape(JSON.parse(example.body), body));
      } catch {
        problems.push(`the body is not JSON: ${text.slice(0, 80)}`);
      }
    }

    if (request.jarOut) {
      const cookie = response.headers.getSetCookie().find((line) => line.startsWith('notelab_session='));
      if (cookie) {
        if (/Max-Age=0/i.test(cookie)) delete jars[request.jarOut];
        else jars[request.jarOut] = cookie.split(';')[0];
      }
    }
    for (const [name, path] of example.save)
      variables[name] = path.split('.').reduce((value, key) => value?.[key], body);

    console.log(
      `${problems.length === 0 ? 'ok  ' : 'FAIL'} ${example.mode.padEnd(6)} ${title} -> ${response.status}`,
    );
    for (const problem of problems) console.log(`       ${problem}`);
    if (problems.length > 0) failed += 1;
  }
} finally {
  for (const { child } of Object.values(servers)) {
    child.kill();
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

console.log(
  failed === 0
    ? `examples check: ${examples.length} examples passed`
    : `examples check: ${failed} of ${examples.length} examples FAILED`,
);
process.exitCode = failed === 0 ? 0 : 1;
