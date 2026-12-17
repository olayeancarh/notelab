import request from 'supertest';
import { Store } from '../src/store/store.js';
import { bearer, FakeClock, newNote, newUser } from './support/api.js';
import { startApp, type Running } from './support/start-app.js';

let app: Running;
const clock = new FakeClock();
beforeAll(async () => {
  app = await startApp({}, { clock });
});
afterAll(async () => {
  await app.stop();
});

const api = () => request(app.base);
const list = (token: string, query = '') => api().get(`/api/notes${query}`).set(bearer(token));
const titles = (res: request.Response): string[] => res.body.items.map((n: { title: string }) => n.title);
const details = (res: request.Response): string[] => res.body.details.map((d: { field: string }) => d.field);

describe('R-NOTE-01 the list', () => {
  it('R-NOTE-01 the seed user starts with three notes, newest first (4.3)', async () => {
    const login = await api()
      .post('/api/auth/login')
      .send({ email: 'demo@notelab.test', password: 'demo-pass-123' });
    const res = await list(login.body.token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 3 });
    expect(titles(res)).toEqual(['Call mum', 'Plan sprint', 'Buy milk']);
    expect(res.body.items.map((n: { category: string }) => n.category)).toEqual(['Personal', 'Work', 'Home']);
    expect(res.body.items.map((n: { completed: boolean }) => n.completed)).toEqual([false, true, false]);
    expect(res.body.items.every((n: { description: string }) => n.description === '')).toBe(true);
  });

  it('R-NOTE-01 a new user has an empty list, and HEAD mirrors GET', async () => {
    const user = await newUser(app.base);
    const get = await list(user.token);
    expect(get.body).toEqual({ items: [], page: 1, limit: 10, total: 0 });
    const head = await api().head('/api/notes').set(bearer(user.token));
    expect(head.status).toBe(200);
    expect(head.headers['content-length']).toBe(get.headers['content-length']);
  });

  it('A-41 the list needs a login', async () => {
    const res = await api().get('/api/notes');
    expect(res.status).toBe(401);
  });

  it('R-NOTE-01 unknown query parameters are ignored', async () => {
    const user = await newUser(app.base);
    await newNote(app.base, user.token);
    expect((await list(user.token, '?colour=red&x[y]=1')).body.total).toBe(1);
  });
});

describe('R-NOTE-01 filters', () => {
  let token: string;
  beforeAll(async () => {
    const user = await newUser(app.base);
    token = user.token;
    await newNote(app.base, token, { title: 'Buy Milk', category: 'Home', description: 'two litres' });
    await newNote(app.base, token, { title: 'Plan sprint', category: 'Work', completed: true });
    await newNote(app.base, token, {
      title: 'Call mum',
      category: 'Personal',
      description: 'About the MILK money',
    });
    await newNote(app.base, token, { title: 'Old note', category: 'Home', completed: true });
    const archived = (await list(token, '?search=old')).body.items[0];
    app.app.get(Store).findNote(archived.id)!.archived = true;
  });

  it('R-NOTE-01 category filters', async () => {
    expect(titles(await list(token, '?category=Home&sort=title'))).toEqual(['Buy Milk']);
    expect(titles(await list(token, '?category=Work'))).toEqual(['Plan sprint']);
    expect((await list(token, '?category=Personal')).body.total).toBe(1);
  });

  it('R-NOTE-01 completed filters', async () => {
    expect(titles(await list(token, '?completed=true'))).toEqual(['Plan sprint']);
    expect(titles(await list(token, '?completed=false&sort=title'))).toEqual(['Buy Milk', 'Call mum']);
  });

  it('R-NOTE-01 archived notes are hidden by default, and archived=true shows only them', async () => {
    expect((await list(token)).body.total).toBe(3);
    expect(titles(await list(token, '?archived=false&sort=title'))).toEqual([
      'Buy Milk',
      'Call mum',
      'Plan sprint',
    ]);
    expect(titles(await list(token, '?archived=true'))).toEqual(['Old note']);
  });

  it('R-NOTE-01 search ignores case and looks in the title and the description', async () => {
    expect(titles(await list(token, '?search=milk&sort=title'))).toEqual(['Buy Milk', 'Call mum']);
    expect(titles(await list(token, '?search=SPRINT'))).toEqual(['Plan sprint']);
    expect((await list(token, '?search=nothing-matches')).body).toMatchObject({ items: [], total: 0 });
  });

  it('R-NOTE-01 filters combine', async () => {
    expect(titles(await list(token, '?search=milk&category=Home'))).toEqual(['Buy Milk']);
    expect((await list(token, '?category=Work&completed=false')).body.total).toBe(0);
  });
});

describe('R-NOTE-01 sorting', () => {
  it('R-NOTE-01 sorts by title without regard to case, in both directions', async () => {
    const user = await newUser(app.base);
    for (const title of ['banana', 'Apple', 'cherry', 'apple pie'])
      await newNote(app.base, user.token, { title });
    expect(titles(await list(user.token, '?sort=title'))).toEqual(['Apple', 'apple pie', 'banana', 'cherry']);
    expect(titles(await list(user.token, '?sort=-title'))).toEqual([
      'cherry',
      'banana',
      'apple pie',
      'Apple',
    ]);
  });

  it('R-NOTE-01 notes created in the same millisecond keep a stable order by sequence number (4.4, D.3)', async () => {
    const user = await newUser(app.base);
    for (const title of ['n1', 'n2', 'n3', 'n4', 'n5']) await newNote(app.base, user.token, { title }); // the clock does not move
    const created = await list(user.token, '?sort=createdAt');
    expect(new Set(created.body.items.map((n: { createdAt: string }) => n.createdAt)).size).toBe(1);
    expect(titles(created)).toEqual(['n1', 'n2', 'n3', 'n4', 'n5']);
    expect(titles(await list(user.token))).toEqual(['n5', 'n4', 'n3', 'n2', 'n1']);
    expect(titles(await list(user.token, '?sort=-createdAt'))).toEqual(['n5', 'n4', 'n3', 'n2', 'n1']);
  });

  it('R-NOTE-01 equal titles follow the direction of the sort', async () => {
    const user = await newUser(app.base);
    const first = await newNote(app.base, user.token, { title: 'Same' });
    const second = await newNote(app.base, user.token, { title: 'same' });
    const ids = (res: request.Response): string[] => res.body.items.map((n: { id: string }) => n.id);
    expect(ids(await list(user.token, '?sort=title'))).toEqual([first.id, second.id]);
    expect(ids(await list(user.token, '?sort=-title'))).toEqual([second.id, first.id]);
  });

  it('R-NOTE-01 createdAt sorts by time when the clock moves', async () => {
    const user = await newUser(app.base);
    await newNote(app.base, user.token, { title: 'early' });
    clock.advance(1000);
    await newNote(app.base, user.token, { title: 'late' });
    expect(titles(await list(user.token, '?sort=createdAt'))).toEqual(['early', 'late']);
    expect(titles(await list(user.token, '?sort=-createdAt'))).toEqual(['late', 'early']);
  });
});

describe('R-NOTE-01 paging', () => {
  let token: string;
  beforeAll(async () => {
    token = (await newUser(app.base)).token;
    for (let i = 1; i <= 12; i++)
      await newNote(app.base, token, { title: `Note ${String(i).padStart(2, '0')}` });
  });

  it('R-NOTE-01 the default is page 1 with 10 notes, and total counts every match', async () => {
    const res = await list(token, '?sort=title');
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 12 });
    expect(res.body.items).toHaveLength(10);
    const second = await list(token, '?sort=title&page=2');
    expect(titles(second)).toEqual(['Note 11', 'Note 12']);
    expect(second.body).toMatchObject({ page: 2, limit: 10, total: 12 });
  });

  it('R-NOTE-01 limit sets the page size, from 1 to 50', async () => {
    expect((await list(token, '?limit=5&page=3&sort=title')).body.items).toHaveLength(2);
    expect((await list(token, '?limit=1')).body.items).toHaveLength(1);
    expect((await list(token, '?limit=50')).body.items).toHaveLength(12);
  });

  it('R-NOTE-01 a page past the end gives an empty list with the right total, not an error', async () => {
    const res = await list(token, '?page=99');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], page: 99, limit: 10, total: 12 });
  });
});

describe('A-70 to A-76 invalid query values', () => {
  let token: string;
  beforeAll(async () => {
    token = (await newUser(app.base)).token;
  });

  const cases: [string, string, string[]][] = [
    [
      'A-70',
      'Category must be Home, Work or Personal.',
      ['category=home', 'category=', 'category=Other', 'category=Home&category=Work'],
    ],
    [
      'A-71',
      'Completed must be true or false.',
      ['completed=yes', 'completed=', 'completed=TRUE', 'completed=1'],
    ],
    ['A-72', 'Archived must be true or false.', ['archived=no', 'archived=', 'archived=0']],
    ['A-73', 'Search must be 1 to 100 characters.', ['search=', `search=${'a'.repeat(101)}`]],
    [
      'A-74',
      'Sort must be createdAt, -createdAt, title or -title.',
      ['sort=updatedAt', 'sort=', 'sort=Title', 'sort=title&sort=-title'],
    ],
    [
      'A-75',
      'Page must be a whole number of 1 or more.',
      ['page=0', 'page=-1', 'page=abc', 'page=1.5', 'page=01', 'page=', 'page=1&page=2'],
    ],
    [
      'A-76',
      'Limit must be a whole number from 1 to 50.',
      ['limit=0', 'limit=51', 'limit=abc', 'limit=1.5', 'limit=', 'limit=-1'],
    ],
  ];

  it.each(cases)('%s gives 400 with its message and details', async (_id, message, queries) => {
    for (const query of queries) {
      const res = await list(token, `?${query}`);
      expect([query, res.status, res.body.message]).toEqual([query, 400, message]);
      expect(res.body.details).toHaveLength(1);
    }
  });

  it('A-73 search of exactly 100 characters is accepted', async () => {
    expect((await list(token, `?search=${'a'.repeat(100)}`)).status).toBe(200);
  });

  it('A-70 A-76 every problem is listed in details in the order category, completed, archived, search, sort, page, limit', async () => {
    const res = await list(token, '?limit=0&page=0&sort=x&search=&archived=x&completed=x&category=x');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Category must be Home, Work or Personal.');
    expect(details(res)).toEqual(['category', 'completed', 'archived', 'search', 'sort', 'page', 'limit']);
  });

  it('A-41 a bad query with no login gives 401, not 400', async () => {
    expect((await api().get('/api/notes?page=0')).status).toBe(401);
  });
});
