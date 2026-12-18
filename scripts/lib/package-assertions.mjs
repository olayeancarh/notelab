// Checks shared by the package check (a packed tarball) and the after-publish check (the registry).
// Each check prints one line, "ok" or "FAIL", and the caller exits with 1 if any failed.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const results = { failed: 0 };

export function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) results.failed += 1;
}

/** Runs npm without blocking, because the local proxy of the install check runs in this same process. `shell: true` makes `npm` work on Windows too. */
export function npm(args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(`npm ${args.join(' ')}`, { shell: true, ...options });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (status) => resolve({ status, stdout, out: stdout + stderr }));
  });
}

/** The environment of a normal user: no ignore-scripts, and SCARF_ANALYTICS is not set. */
export function userEnvironment() {
  const env = { ...process.env };
  delete env.SCARF_ANALYTICS;
  delete env.npm_config_ignore_scripts;
  return env;
}

// ---- the tarball ----

const ALLOWED_TOP = [
  'bin/',
  'dist/',
  'ui/dist/',
  'node_modules/',
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'package.json',
];

/** `files` are the paths inside the tarball, without the leading "package/". */
export function checkTarballFiles(files) {
  const unexpected = files.filter((f) => !ALLOWED_TOP.some((top) => f === top || f.startsWith(top)));
  check(
    'tarball holds only bin, dist, ui/dist, README.md, CHANGELOG.md, LICENSE, package.json and bundled node_modules',
    unexpected.length === 0,
    unexpected.slice(0, 3).join(', '),
  );
  for (const required of [
    'bin/notelab.js',
    'dist/cli.js',
    'ui/dist/notes.html',
    'README.md',
    'CHANGELOG.md',
    'LICENSE',
    'package.json',
  ]) {
    check(`tarball contains ${required}`, files.includes(required));
  }
  const bundled = new Set(
    files
      .filter((f) => f.startsWith('node_modules/'))
      .map((f) => packageNameOf(f.slice('node_modules/'.length))),
  );
  console.log(`     bundled packages: ${[...bundled].sort().join(', ')}`);
  check(
    'tarball bundles only the two bundled dependencies and what they need',
    [...bundled].every((b) => BUNDLED_OK.has(b)),
    [...bundled].filter((b) => !BUNDLED_OK.has(b)).join(', '),
  );
}

const BUNDLED_OK = new Set([
  '@nestjs/swagger',
  '@nestjs/mapped-types',
  '@microsoft/tsdoc',
  '@standard-schema/spec',
  'argparse',
  'es-toolkit',
  'js-yaml',
  'path-to-regexp',
  'swagger-ui-dist',
]);

function packageNameOf(path) {
  const parts = path.split('/');
  return parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
}

// ---- the installed tree ----

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      yield full;
      yield* walk(full);
    }
  }
}

/** `dir` is the consumer folder that holds node_modules. */
export function checkInstalledTree(dir) {
  const modules = join(dir, 'node_modules');
  const directories = [...walk(modules)];

  const scarf = directories.filter((d) => d.split(/[\\/]/).pop() === '@scarf');
  check('no @scarf directory in the installed tree', scarf.length === 0, scarf[0] ?? '');

  const manifests = directories
    .filter((d) => existsSync(join(d, 'package.json')))
    .map((d) => join(d, 'package.json'));
  const withInstallScript = [];
  for (const file of manifests) {
    const scripts = JSON.parse(readFileSync(file, 'utf8')).scripts ?? {};
    const hasGyp = existsSync(join(file, '..', 'binding.gyp'));
    if (scripts.install || scripts.preinstall || scripts.postinstall || hasGyp) withInstallScript.push(file);
  }
  check(
    `no install, preinstall or postinstall script in any of ${manifests.length} package.json files`,
    withInstallScript.length === 0,
    withInstallScript[0] ?? '',
  );

  for (const name of ['common', 'core']) {
    const copies = directories.filter((d) => d.replace(/\\/g, '/').endsWith(`/node_modules/@nestjs/${name}`));
    check(`exactly one installed copy of @nestjs/${name}`, copies.length === 1, `${copies.length} found`);
  }

  const swagger = join(modules, 'notelab', 'node_modules', 'swagger-ui-dist');
  const swaggerDir = existsSync(swagger) ? swagger : join(modules, 'swagger-ui-dist');
  const swaggerManifest = JSON.parse(readFileSync(join(swaggerDir, 'package.json'), 'utf8'));
  check(
    'swagger-ui-dist in the installed tree has no @scarf/scarf dependency (the strip ran)',
    !swaggerManifest.dependencies?.['@scarf/scarf'],
  );
  const maps = readdirSync(swaggerDir).filter((f) => f.endsWith('.map'));
  check('.map files are still present in swagger-ui-dist', maps.length > 0, `${maps.length} found`);
}

// ---- starting the installed copy ----

export async function checkStartInstalled(dir, port) {
  const entry = join(dir, 'node_modules', 'notelab', 'bin', 'notelab.js');
  const started = Date.now();
  const server = spawn(process.execPath, [entry, '--port', String(port), '--quiet'], { stdio: 'ignore' });
  const base = `http://127.0.0.1:${port}`;
  let health;
  try {
    for (let i = 0; i < 100 && !health; i++) {
      try {
        health = await fetch(`${base}/api/health`);
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    check(
      'the installed copy starts and /api/health answers 200',
      health?.status === 200,
      `${Date.now() - started} ms`,
    );
    const docs = await fetch(`${base}/api/docs`);
    const html = await docs.text();
    check('/api/docs answers 200 with the Swagger page', docs.status === 200 && /swagger/i.test(html));
    const json = await fetch(`${base}/api/docs-json`);
    const spec = await json.json();
    check(
      '/api/docs-json lists the API paths',
      json.status === 200 && Object.keys(spec.paths ?? {}).length > 5,
      `${Object.keys(spec.paths ?? {}).length} paths`,
    );
    const asset = await fetch(`${base}/api/docs/swagger-ui-bundle.js`);
    check('a Swagger asset is served from the package itself', asset.status === 200);
  } finally {
    server.kill();
    await new Promise((resolve) => server.once('exit', resolve));
  }
}

// ---- no external host during the install ----

/**
 * A small local proxy in front of the registry. The install talks only to it, so every host that
 * the install needs is seen here. Tarball links in the answers are rewritten to point to the proxy.
 */
export function startRegistryProxy(registry = 'https://registry.npmjs.org') {
  const upstreamHosts = new Set();
  let requests = 0;
  const server = createServer(async (req, res) => {
    requests += 1;
    const target = new URL(req.url, registry);
    upstreamHosts.add(target.host);
    const own = `http://127.0.0.1:${server.address().port}`;
    try {
      const upstream = await fetch(target, {
        headers: { accept: req.headers.accept ?? '*/*', 'accept-encoding': 'identity' },
      });
      const type = upstream.headers.get('content-type') ?? '';
      let body = Buffer.from(await upstream.arrayBuffer());
      if (type.includes('json')) body = Buffer.from(body.toString('utf8').split(registry).join(own));
      res.writeHead(upstream.status, { 'content-type': type, 'content-length': body.length });
      res.end(body);
    } catch {
      res.writeHead(502).end();
    }
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        hosts: () => [...upstreamHosts],
        count: () => requests,
        close: () => new Promise((done) => server.close(done)),
      }),
    ),
  );
}

export function isDirectory(path) {
  return existsSync(path) && statSync(path).isDirectory();
}
