// After-publish check: installs a published version from the registry into a clean folder and runs
// the same checks as the package check. Run it only after a publish:
//   node scripts/after-publish.mjs 1.0.0
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extract, readTarball } from './lib/tar.mjs';
import {
  check,
  checkInstalledTree,
  checkStartInstalled,
  checkTarballFiles,
  npm,
  results,
  userEnvironment,
} from './lib/package-assertions.mjs';

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('Usage: node scripts/after-publish.mjs <version>, for example 1.0.0');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'notelab-published-'));
try {
  // The tarball as the registry serves it: file list and the manifest inside.
  const pack = await npm(['pack', `notelab@${version}`, '--json', '--pack-destination', `"${work}"`], {
    env: userEnvironment(),
  });
  check(
    `npm pack notelab@${version} downloaded the published tarball`,
    pack.status === 0,
    pack.status === 0 ? '' : pack.out.slice(-300),
  );
  if (pack.status !== 0) process.exit(1);
  const tarball = join(work, JSON.parse(pack.stdout.slice(pack.stdout.indexOf('[')))[0].filename);
  const entries = readTarball(tarball);
  checkTarballFiles(entries.map((entry) => entry.name));
  extract(entries, join(work, 'unpacked'));

  // A clean folder and a clean cache, install scripts allowed, SCARF_ANALYTICS not set.
  const consumer = join(work, 'consumer');
  mkdirSync(consumer);
  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'consumer', version: '1.0.0', private: true }),
  );
  const install = await npm(
    ['install', `notelab@${version}`, '--cache', `"${join(work, 'cache')}"`, '--no-audit', '--no-fund'],
    { cwd: consumer, env: userEnvironment() },
  );
  check(
    `npm install notelab@${version} succeeded without --ignore-scripts`,
    install.status === 0,
    install.status === 0 ? '' : install.out.slice(-400),
  );

  checkInstalledTree(consumer);
  await checkStartInstalled(consumer, 5740 + Math.floor(Math.random() * 100));
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(
  results.failed === 0
    ? 'after-publish check: all checks passed'
    : `after-publish check: ${results.failed} check(s) FAILED`,
);
process.exitCode = results.failed === 0 ? 0 : 1;
