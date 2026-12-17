// UI smoke check: starts the built server, every page must answer 200 and contain its heading text.
import { spawn } from 'node:child_process';
import { TEXTS } from '../ui/dist/js/texts.js';

const port = 5731;
const server = spawn(process.execPath, ['bin/notelab.js', '--port', String(port), '--quiet'], {
  stdio: 'ignore',
});
const base = `http://127.0.0.1:${port}`;
const pages = [
  ['/', 'U-92'],
  ['/login.html', 'U-01'],
  ['/register.html', 'U-10'],
  ['/notes.html', 'U-23'],
  ['/note.html', 'U-69'],
  ['/profile.html', 'U-80'],
];
let failed = false;
try {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`${base}/api/health`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  for (const [path, id] of pages) {
    const response = await fetch(base + path);
    const html = await response.text();
    const ok = response.status === 200 && html.includes(TEXTS[id]);
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${path} ${response.status} ${id}`);
    failed ||= !ok;
  }
  const missing = await fetch(`${base}/nowhere.html`);
  const okMissing = missing.status === 404 && (await missing.text()).includes(TEXTS['U-90']);
  console.log(`${okMissing ? 'ok  ' : 'FAIL'} /nowhere.html ${missing.status} U-90`);
  failed ||= !okMissing;
} finally {
  server.kill();
  await new Promise((r) => server.once('exit', r));
}
process.exitCode = failed ? 1 : 0;
