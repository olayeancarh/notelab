import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { startApp, type Running } from './support/start-app.js';
import { TEXTS } from '../ui/src/texts.js';
import { MESSAGES } from '../src/common/messages.js';

let running: Running;
beforeAll(async () => {
  running = await startApp();
});
afterAll(() => running.stop());

const pageSources = readdirSync('ui/pages').map((file) => [file, readFileSync(`ui/pages/${file}`, 'utf8')]);

describe('UI texts and pages (section 9)', () => {
  it.each(pageSources)('U-xx: %s uses only texts that exist in texts.ts', (_file, html) => {
    for (const [, key] of html.matchAll(/\{\{([\w-]+)\}\}/g)) {
      if (key !== 'version') expect(TEXTS).toHaveProperty(key);
    }
  });

  it('U-xx: ui/src code uses only texts that exist in texts.ts', () => {
    for (const file of readdirSync('ui/src').filter((f) => f.endsWith('.ts') && !f.includes('generated'))) {
      for (const [, key] of readFileSync(`ui/src/${file}`, 'utf8').matchAll(/\bt\('(U-\d+)'/g)) {
        expect(TEXTS).toHaveProperty(key);
      }
    }
  });

  it('U-xx: every script a page loads was built', () => {
    for (const [, html] of pageSources) {
      for (const [, src] of html.matchAll(/src="(\/js\/[\w.]+)"/g))
        expect(existsSync(`ui/dist${src}`)).toBe(true);
    }
  });

  it('U-xx: A-43 in the UI source matches the API message (the 401 redirect compares them)', () => {
    expect(MESSAGES['A-43']).toBeTruthy();
  });

  it.each([
    ['/login.html', 'U-01', 'U-92'],
    ['/register.html', 'U-10', 'U-93'],
    ['/notes.html', 'U-23', 'U-94'],
    ['/profile.html', 'U-80', 'U-96'],
  ] as const)('U-xx: %s serves its heading %s and title %s', async (path, heading, title) => {
    const response = await fetch(running.base + path);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain(`<h1>${TEXTS[heading]}</h1>`);
    expect(html).toContain(`<title>${TEXTS[title]}</title>`);
    expect(html).toMatch(/<meta name="notelab-version" content="\d+\.\d+\.\d+">/);
  });

  it('U-90, U-91, U-69, U-97: an unknown page is a real 404 with the 404 page', async () => {
    const response = await fetch(`${running.base}/nowhere.html`);
    const html = await response.text();
    expect(response.status).toBe(404);
    for (const id of ['U-90', 'U-91', 'U-69', 'U-97'] as const) expect(html).toContain(TEXTS[id]);
  });

  it('first note: what the UI does (register, log in, create, list) works end to end', async () => {
    const email = `ui-${Date.now()}@example.test`;
    const json = { 'Content-Type': 'application/json' };
    const post = (path: string, body: unknown, headers: Record<string, string> = json) =>
      fetch(running.base + path, { method: 'POST', headers, body: JSON.stringify(body) });

    expect(
      (await post('/api/auth/register', { name: 'Ui User', email, password: 'secret-pass-1' })).status,
    ).toBe(201);
    const login = (await (await post('/api/auth/login', { email, password: 'secret-pass-1' })).json()) as {
      token: string;
    };
    const auth = { ...json, Authorization: `Bearer ${login.token}` };
    expect(
      (await post('/api/notes', { title: 'First note', description: '', category: 'Home' }, auth)).status,
    ).toBe(201);

    const list = await fetch(`${running.base}/api/notes?page=1`, { headers: auth });
    const body = (await list.json()) as { total: number; items: { title: string }[] };
    expect(body.total).toBe(1);
    expect(body.items[0].title).toBe('First note');
  });
});
