// Builds the UI into ui/dist (never run on the learner's machine, only before publishing).
//  1. copies the API messages next to the UI source, so the UI can compare with them (A-43)
//  2. compiles ui/src with tsc into ui/dist/js
//  3. fills the {{U-xx}} and {{version}} markers of ui/pages/*.html from ui/src/texts.ts,
//     so every UI text exists once, in texts.ts, and is already in the HTML before any script runs
//  4. copies the stylesheet
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

rmSync('ui/dist', { recursive: true, force: true });
mkdirSync('ui/dist', { recursive: true });
copyFileSync('src/common/messages.ts', 'ui/src/messages.generated.ts');

const tsc = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'ui/tsconfig.json'], {
  stdio: 'inherit',
});
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

const { TEXTS } = await import(pathToFileURL('ui/dist/js/texts.js').href);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

for (const file of readdirSync('ui/pages')) {
  const html = readFileSync(`ui/pages/${file}`, 'utf8').replace(/\{\{([\w-]+)\}\}/g, (_, key) => {
    if (key === 'version') return version;
    if (!(key in TEXTS)) throw new Error(`${file}: unknown text ${key}`);
    return escapeHtml(TEXTS[key]);
  });
  writeFileSync(`ui/dist/${file}`, html);
}
copyFileSync('ui/styles.css', 'ui/dist/styles.css');
