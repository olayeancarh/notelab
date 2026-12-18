// Writes docs/coverage-report.md: one row per rule ID, with the tests that name it and their result.
// It runs the whole Jest suite once, reads Jest's JSON result, and finds IDs in the test names.
// Run: npm run coverage:report
//
// Which IDs get a row is read from docs/CONTRACT.md: the route IDs (R-...), every message of
// Appendix A (A-..., S-..., INVALID_JSON) and the cross-cutting sections listed below.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const contract = readFileSync('docs/CONTRACT.md', 'utf8').replace(/\r/g, '');

// Parts of the contract that are not routes or messages. A test covers one by starting its name
// with the section number, for example "§5.3 ...". A test named "§10.2" counts for "§10".
const SECTIONS = [
  ['§5.1', 'Request rules: JSON bodies and content types'],
  ['§5.3', 'Response headers'],
  ['§5.4', 'Error body shape'],
  ['§5.6', 'Malformed JSON answer'],
  ['§7.3', 'Cookie mode'],
  ['§8.3', 'Notes belong to their owner'],
  ['§10', 'Startup, logging and shutdown'],
  ['§11', 'Security and things NoteLab must not do'],
];

// Release 1.1: the archive and attachments routes and the messages only they use.
const PLANNED_FOR_1_1 = new Set(['R-NOTE-07', 'R-NOTE-08', 'A-13', 'A-80', 'A-81', 'A-82', 'A-83']);

// Rows that a person has to check by hand (status "manual"). A passing test still counts if there is one.
const MANUAL = {
  '§10': 'Ctrl+C on Windows cannot be sent by a test',
  '§11': 'no requests to other hosts: check the Network tab on /api/docs and the pages',
};

function readRows() {
  const rows = [];
  for (const line of contract.split('\n')) {
    const route = line.match(/^\| (R-[A-Z]+-\d+) \| (.*?) \|/);
    if (route) rows.push({ id: route[1], what: route[2].replace(/`/g, '') });
  }
  const start = contract.indexOf('## Appendix A');
  const appendix = contract.slice(start, contract.indexOf('\n## ', start + 5));
  for (const line of appendix.split('\n')) {
    const message = line.match(/^\| ((?:A|S)-\d+|INVALID_JSON) \| `(.*?)`/);
    if (message) rows.push({ id: message[1], what: message[2] });
  }
  for (const [id, what] of SECTIONS) rows.push({ id, what });
  return rows;
}

function runJest(outputFile) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ['--experimental-vm-modules', 'node_modules/jest/bin/jest.js', '--json', `--outputFile=${outputFile}`],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
    child.on('close', resolve);
  });
}

const build = spawn('npm run build', { shell: true, stdio: 'inherit' });
await new Promise((resolve) => build.on('close', resolve));

const work = mkdtempSync(join(tmpdir(), 'notelab-coverage-'));
const outputFile = join(work, 'jest.json');
await runJest(outputFile);
const jest = JSON.parse(readFileSync(outputFile, 'utf8'));
rmSync(work, { recursive: true, force: true });

// ---- which test names which ID ----

const ID_PATTERN = /(?<![\w-])(R-[A-Z]+-\d+|A-\d+|S-\d+|INVALID_JSON|§\d+(?:\.\d+)*)/g;
const tests = jest.testResults.flatMap((file) =>
  file.assertionResults.map((t) => ({
    name: t.title,
    status: t.status,
    failure: (t.failureMessages ?? []).join('\n'),
  })),
);

function testsFor(rowId) {
  return tests.filter((test) =>
    [...test.name.matchAll(ID_PATTERN)].some(([id]) => id === rowId || id.startsWith(`${rowId}.`)),
  );
}

// ---- the report ----

const cell = (text) => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ');
const lines = [];
const notCovered = [];
let failedTests = 0;

for (const row of readRows()) {
  const found = testsFor(row.id);
  const passed = found.filter((t) => t.status === 'passed').length;
  const failed = found.filter((t) => t.status === 'failed').length;
  const skipped = found.length - passed - failed;
  failedTests += failed;

  let status;
  if (failed > 0) status = 'FAILING';
  else if (PLANNED_FOR_1_1.has(row.id)) status = 'planned for 1.1';
  else if (passed > 0) status = 'covered';
  else if (MANUAL[row.id]) status = 'manual';
  else status = 'NOT COVERED';
  if (status === 'NOT COVERED' || status === 'FAILING') notCovered.push(`${row.id} (${status})`);

  const result =
    found.length === 0
      ? 'no tests'
      : `${passed} passed${failed ? `, ${failed} failed` : ''}${skipped ? `, ${skipped} skipped` : ''}`;
  const names = found.map((t) => cell(t.name)).join('<br>');
  const note =
    MANUAL[row.id] && status !== 'NOT COVERED'
      ? `${names ? `${names}<br>` : ''}Manual check: ${MANUAL[row.id]}`
      : names;
  lines.push(`| ${row.id} | ${cell(row.what)} | ${status} | ${result} | ${note || '-'} |`);
}

const count = (word) => lines.filter((line) => line.split(' | ')[2] === word).length;
const report = [
  '# Coverage report',
  '',
  'One row for each rule ID of `docs/CONTRACT.md`: the routes, the messages of Appendix A, the startup messages and the cross-cutting sections. A row is *covered* when at least one passing test has the ID in its name. The result is from the last run of `npm run coverage:report`, which runs the whole test suite.',
  '',
  `Rows: ${lines.length}. Covered: ${count('covered')}. Planned for 1.1: ${count('planned for 1.1')}. Manual: ${count('manual')}. NOT COVERED: ${count('NOT COVERED')}. Failing: ${count('FAILING')}.`,
  '',
  `Tests run: ${jest.numTotalTests}. Passed: ${jest.numPassedTests}. Failed: ${jest.numFailedTests}. Skipped: ${jest.numPendingTests}.`,
  '',
  '| ID | What | Status | Last run | Tests |',
  '|---|---|---|---|---|',
  ...lines,
  '',
].join('\n');
writeFileSync('docs/coverage-report.md', report);

console.log(
  `coverage report: ${lines.length} rows, tests ${jest.numPassedTests}/${jest.numTotalTests} passed`,
);
console.log(
  notCovered.length === 0
    ? 'every ID is covered, planned or a manual check'
    : `NOT COVERED or failing: ${notCovered.join(', ')}`,
);
for (const test of tests.filter((t) => t.status === 'failed'))
  console.log(`FAILED: ${test.name}\n${test.failure.slice(0, 600)}`);
process.exitCode = notCovered.length === 0 && failedTests === 0 && jest.numFailedTests === 0 ? 0 : 1;
