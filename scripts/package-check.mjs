// Package check: packs the project, unpacks the tarball, installs it the way a normal user would
// (install scripts allowed, SCARF_ANALYTICS not set) and checks the result. Run: npm run check:package
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { extract, readTarball } from './lib/tar.mjs';
import {
  check,
  checkInstalledTree,
  checkStartInstalled,
  checkTarballFiles,
  npm,
  results,
  startRegistryProxy,
  userEnvironment,
} from './lib/package-assertions.mjs';

const work = mkdtempSync(join(tmpdir(), 'notelab-pack-'));
const proxy = await startRegistryProxy();
try {
  // 1. pack (the prepack step builds and strips @scarf)
  const pack = await npm(['pack', '--json', '--pack-destination', `"${work}"`]);
  console.log(
    pack.out
      .split('\n')
      .filter((line) => line.includes('strip-scarf'))
      .join('\n'),
  );
  check('npm pack succeeded', pack.status === 0, pack.status === 0 ? '' : pack.out.slice(-300));
  const tarball = join(work, JSON.parse(pack.stdout.slice(pack.stdout.indexOf('[')))[0].filename);
  console.log(`     tarball: ${tarball}`);
  check(
    'the strip script printed its line during pack',
    pack.out.includes('strip-scarf: removed @scarf/scarf'),
  );

  // 2. the strip script is idempotent: a second and third run leave swagger-ui-dist/package.json unchanged
  const manifest = 'node_modules/swagger-ui-dist/package.json';
  const hash = () => createHash('sha256').update(readFileSync(manifest)).digest('hex');
  const before = hash();
  for (let i = 0; i < 2; i++) spawnSync(process.execPath, ['scripts/strip-scarf.mjs'], { encoding: 'utf8' });
  check(
    'the strip script is idempotent (package.json is byte-identical after two more runs)',
    hash() === before,
  );

  // 3. unpack and look inside
  const unpacked = join(work, 'unpacked');
  const entries = readTarball(tarball);
  extract(entries, unpacked);
  const files = entries.map((entry) => entry.name);
  checkTarballFiles(files);
  const inside = JSON.parse(
    readFileSync(join(unpacked, 'node_modules', 'swagger-ui-dist', 'package.json'), 'utf8'),
  );
  check(
    'the swagger-ui-dist inside the tarball has no @scarf/scarf dependency',
    !inside.dependencies?.['@scarf/scarf'],
  );

  // 4. install it like a user: clean folder, clean cache, scripts allowed, only the local proxy as registry
  const consumer = join(work, 'consumer');
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'consumer', version: '1.0.0', private: true }),
  );
  const install = await npm(
    [
      'install',
      `"${tarball}"`,
      '--registry',
      proxy.url,
      '--cache',
      `"${join(work, 'cache')}"`,
      '--no-audit',
      '--no-fund',
    ],
    { cwd: consumer, env: userEnvironment() },
  );
  check(
    'npm install of the tarball succeeded without --ignore-scripts',
    install.status === 0,
    install.status === 0 ? '' : install.out.slice(-400),
  );
  console.log(
    `     registry requests: ${proxy.count()}, hosts behind the proxy: ${proxy.hosts().join(', ')}`,
  );
  check(
    'the install contacted only registry.npmjs.org (through the local proxy)',
    proxy.count() > 0 && proxy.hosts().every((h) => h === 'registry.npmjs.org'),
  );

  checkInstalledTree(consumer);
  await checkStartInstalled(consumer, 5740 + Math.floor(Math.random() * 100));
} finally {
  await proxy.close();
  rmSync(work, { recursive: true, force: true });
}
console.log(
  results.failed === 0
    ? 'package check: all checks passed'
    : `package check: ${results.failed} check(s) FAILED`,
);
process.exitCode = results.failed === 0 ? 0 : 1;
