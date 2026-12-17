import request from 'supertest';
import { Store } from '../src/store/store.js';
import { bearer, FakeClock, newNote, newUser, PASSWORD } from './support/api.js';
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
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MISSING = '123e4567-e89b-42d3-a456-426614174000';

const post = (token: string, body: unknown) =>
  api()
    .post('/api/notes')
    .set(bearer(token))
    .send(body as object);
const put = (token: string, id: string, body: unknown) =>
  api()
    .put(`/api/notes/${id}`)
    .set(bearer(token))
    .send(body as object);
const patch = (token: string, id: string, body: unknown) =>
  api()
    .patch(`/api/notes/${id}`)
    .set(bearer(token))
    .send(body as object);
const messages = (res: request.Response): string[] =>
  res.body.details.map((d: { message: string }) => d.message);

describe('R-NOTE-02 create', () => {
  it('R-NOTE-02 returns 201 with the note, the defaults and a Location header', async () => {
    const user = await newUser(app.base);
    const res = await post(user.token, {
      title: '  Buy bread  ',
      category: 'Work',
      id: 'x',
      archived: true,
      attachments: [1],
      createdAt: 'y',
      updatedAt: 'z',
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(UUID),
      title: 'Buy bread',
      description: '',
      category: 'Work',
      completed: false,
      archived: false,
      attachments: [],
      createdAt: expect.stringMatching(ISO),
      updatedAt: expect.stringMatching(ISO),
    });
    expect(res.headers.location).toBe(`/api/notes/${res.body.id}`);
    expect(res.body.createdAt).toBe(res.body.updatedAt);
    expect(JSON.stringify(res.body)).not.toMatch(/owner|seq/i);
  });

  it('R-NOTE-02 keeps the description as sent, with spaces, and accepts completed', async () => {
    const user = await newUser(app.base);
    const res = await post(user.token, {
      title: 'x',
      category: 'Personal',
      description: '  spaced  ',
      completed: true,
    });
    expect(res.body).toMatchObject({ description: '  spaced  ', completed: true });
  });

  it('A-50 a missing, empty or blank title gives 400', async () => {
    const user = await newUser(app.base);
    for (const title of [undefined, '', '   ']) {
      const res = await post(user.token, { title, category: 'Home' });
      expect([title, res.status, res.body.message]).toEqual([title, 400, 'Title is required.']);
    }
  });

  it('A-51 a title that is not text gives 400, and null counts as present and wrong (contract D.3)', async () => {
    const user = await newUser(app.base);
    for (const title of [5, null, true, ['a'], {}]) {
      const res = await post(user.token, { title, category: 'Home' });
      expect([title, res.body.message]).toEqual([title, 'Title must be text.']);
    }
  });

  it('A-52 a title longer than 100 after trimming gives 400, and exactly 100 is fine', async () => {
    const user = await newUser(app.base);
    const long = await post(user.token, { title: 'a'.repeat(101), category: 'Home' });
    expect(long.body.message).toBe('Title must be 100 characters or fewer.');
    expect((await post(user.token, { title: ` ${'a'.repeat(100)} `, category: 'Home' })).status).toBe(201);
  });

  it('A-54 a description that is not text or longer than 1000 gives 400', async () => {
    const user = await newUser(app.base);
    for (const description of [5, null, 'a'.repeat(1001)]) {
      const res = await post(user.token, { title: 'x', category: 'Home', description });
      expect([String(description).slice(0, 5), res.body.message]).toEqual([
        String(description).slice(0, 5),
        'Description must be text of 1000 characters or fewer.',
      ]);
    }
    expect(
      (await post(user.token, { title: 'x', category: 'Home', description: 'a'.repeat(1000) })).status,
    ).toBe(201);
  });

  it('A-55 a missing category gives 400', async () => {
    const user = await newUser(app.base);
    const res = await post(user.token, { title: 'x' });
    expect(res.body.message).toBe('Category is required.');
  });

  it('A-56 a category that is not Home, Work or Personal gives 400', async () => {
    const user = await newUser(app.base);
    for (const category of ['home', 'Other', '', 5, null]) {
      const res = await post(user.token, { title: 'x', category });
      expect([category, res.body.message]).toEqual([category, 'Category must be Home, Work or Personal.']);
    }
  });

  it('A-58 completed must be a real JSON boolean, not the text "true"', async () => {
    const user = await newUser(app.base);
    for (const completed of ['true', 1, null, 'false']) {
      const res = await post(user.token, { title: 'x', category: 'Home', completed });
      expect([completed, res.body.message]).toEqual([completed, 'Completed must be true or false.']);
    }
  });

  it('A-50 A-55 every problem is listed in details, in the order title, description, category, completed', async () => {
    const user = await newUser(app.base);
    const res = await post(user.token, { title: '', description: 5, category: 'x', completed: 'yes' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Title is required.');
    expect(res.body.details).toEqual([
      { field: 'title', message: 'Title is required.' },
      { field: 'description', message: 'Description must be text of 1000 characters or fewer.' },
      { field: 'category', message: 'Category must be Home, Work or Personal.' },
      { field: 'completed', message: 'Completed must be true or false.' },
    ]);
    expect(messages(await post(user.token, {}))).toEqual(['Title is required.', 'Category is required.']);
  });

  it('A-12 INVALID_JSON A-11 create answers body errors in the order of D.1', async () => {
    const user = await newUser(app.base);
    const raw = (type: string, body: string) =>
      api().post('/api/notes').set(bearer(user.token)).set('Content-Type', type).send(body);
    expect((await raw('text/plain', '{bad')).status).toBe(415);
    expect((await raw('application/json', '{bad')).body.code).toBe('INVALID_JSON');
    expect((await raw('application/json', '"text"')).body.message).toBe(
      'Request body must be a JSON object.',
    );
  });

  it('A-41 create without a login gives 401, before any body check', async () => {
    const res = await api().post('/api/notes').set('Content-Type', 'text/plain').send('{bad');
    expect(res.status).toBe(401);
  });
});

describe('R-NOTE-03 get one', () => {
  it('R-NOTE-03 returns the note', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token, { title: 'Mine' });
    const res = await api().get(`/api/notes/${note.id}`).set(bearer(user.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(note);
  });

  it('R-NOTE-03 an id in upper case finds the same note', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    const res = await api()
      .get(`/api/notes/${String(note.id).toUpperCase()}`)
      .set(bearer(user.token));
    expect(res.status).toBe(200);
  });

  it('A-60 an id that is not a UUID gives 400, without details', async () => {
    const user = await newUser(app.base);
    for (const id of ['abc', '123', 'not-a-uuid-at-all', `${MISSING}x`]) {
      const res = await api().get(`/api/notes/${id}`).set(bearer(user.token));
      expect([id, res.status, res.body.message]).toEqual([id, 400, 'Note id must be a valid UUID.']);
      expect(res.body.details).toBeUndefined();
    }
  });

  it('A-61 a note that does not exist gives 404', async () => {
    const user = await newUser(app.base);
    const res = await api().get(`/api/notes/${MISSING}`).set(bearer(user.token));
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: 'Not Found', message: 'Note not found.' });
  });

  it('A-41 A-42 get without a login or with a bad token gives 401', async () => {
    expect((await api().get(`/api/notes/${MISSING}`)).body.message).toBe('Authentication required.');
    expect((await api().get(`/api/notes/${MISSING}`).set(bearer('nope'))).body.message).toBe(
      'Invalid token.',
    );
  });
});

describe('R-NOTE-04 replace (PUT)', () => {
  it('R-NOTE-04 replaces the four fields, keeps createdAt and changes updatedAt', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token, {
      title: 'Old',
      description: 'old text',
      completed: true,
    });
    clock.advance(5000);
    const res = await put(user.token, String(note.id), {
      title: ' New ',
      description: '',
      category: 'Work',
      completed: false,
      archived: true,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: note.id,
      title: 'New',
      description: '',
      category: 'Work',
      completed: false,
      archived: false,
    });
    expect(res.body.createdAt).toBe(note.createdAt);
    expect(res.body.updatedAt).toBe(new Date(clock.now()).toISOString());
    expect(res.body.updatedAt).not.toBe(note.updatedAt);
    expect((await api().get(`/api/notes/${note.id}`).set(bearer(user.token))).body).toEqual(res.body);
  });

  it('A-50 A-53 A-55 A-57 every missing field gives its own "required" message, all in details', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    const res = await put(user.token, String(note.id), {});
    expect(res.status).toBe(400);
    expect(messages(res)).toEqual([
      'Title is required.',
      'Description is required.',
      'Category is required.',
      'Completed is required.',
    ]);
    const one = await put(user.token, String(note.id), { title: 'x', category: 'Home', completed: true });
    expect(one.body.message).toBe('Description is required.');
  });

  it('A-51 A-54 A-56 A-58 wrong values give 400 on PUT', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    const res = await put(user.token, String(note.id), {
      title: 5,
      description: 5,
      category: 5,
      completed: 5,
    });
    expect(messages(res)).toEqual([
      'Title must be text.',
      'Description must be text of 1000 characters or fewer.',
      'Category must be Home, Work or Personal.',
      'Completed must be true or false.',
    ]);
  });

  it('A-61 PUT on a note that does not exist gives 404', async () => {
    const user = await newUser(app.base);
    const res = await put(user.token, MISSING, {
      title: 'x',
      description: '',
      category: 'Home',
      completed: false,
    });
    expect(res.status).toBe(404);
  });
});

describe('R-NOTE-05 change some fields (PATCH)', () => {
  it('R-NOTE-05 changes only the fields that are sent', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token, {
      title: 'Keep',
      description: 'keep me',
      category: 'Work',
    });
    clock.advance(1000);
    const res = await patch(user.token, String(note.id), { completed: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: 'Keep',
      description: 'keep me',
      category: 'Work',
      completed: true,
    });
    expect(res.body.updatedAt).not.toBe(note.updatedAt);
    const rename = await patch(user.token, String(note.id), { title: ' Renamed ', description: '' });
    expect(rename.body).toMatchObject({ title: 'Renamed', description: '', completed: true });
  });

  it('A-62 a body with none of the four fields gives 400, without details', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    for (const body of [{}, { id: 'x', archived: true, other: 1 }]) {
      const res = await patch(user.token, String(note.id), body);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Provide at least one field to update.');
      expect(res.body.details).toBeUndefined();
    }
  });

  it('A-50 A-52 A-56 A-58 a field that is sent is checked, and fields that are not sent are not', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    const id = String(note.id);
    expect((await patch(user.token, id, { title: '' })).body.message).toBe('Title is required.');
    expect((await patch(user.token, id, { title: 'a'.repeat(101) })).body.message).toBe(
      'Title must be 100 characters or fewer.',
    );
    expect((await patch(user.token, id, { category: 'x' })).body.message).toBe(
      'Category must be Home, Work or Personal.',
    );
    expect(messages(await patch(user.token, id, { completed: 'x', title: 5 }))).toEqual([
      'Title must be text.',
      'Completed must be true or false.',
    ]);
  });

  it('A-61 PATCH on a note that does not exist gives 404', async () => {
    const user = await newUser(app.base);
    expect((await patch(user.token, MISSING, { completed: true })).status).toBe(404);
  });
});

describe('R-NOTE-06 delete', () => {
  it('R-NOTE-06 returns 204, the note is gone, and a second delete gives 404', async () => {
    const user = await newUser(app.base);
    const note = await newNote(app.base, user.token);
    const res = await api().delete(`/api/notes/${note.id}`).set(bearer(user.token));
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await api().get(`/api/notes/${note.id}`).set(bearer(user.token))).status).toBe(404);
    const again = await api().delete(`/api/notes/${note.id}`).set(bearer(user.token));
    expect(again.status).toBe(404);
    expect(again.body.message).toBe('Note not found.');
  });

  it('A-60 A-41 delete checks the login first, then the id', async () => {
    const user = await newUser(app.base);
    expect((await api().delete('/api/notes/abc')).status).toBe(401);
    expect((await api().delete('/api/notes/abc').set(bearer(user.token))).status).toBe(400);
  });
});

describe('§8.3 notes of another user', () => {
  it("§8.3 A-61 GET, PUT, PATCH and DELETE of another user's note answer exactly like a note that does not exist", async () => {
    const [owner, other] = await Promise.all([newUser(app.base), newUser(app.base)]);
    const note = await newNote(app.base, owner.token, { title: 'Private' });
    const id = String(note.id);
    const valid = { title: 'Hacked', description: '', category: 'Home', completed: true };
    const requests = (target: string) => [
      api().get(`/api/notes/${target}`).set(bearer(other.token)),
      put(other.token, target, valid),
      patch(other.token, target, { title: 'Hacked' }),
      api().delete(`/api/notes/${target}`).set(bearer(other.token)),
    ];
    const foreign = await Promise.all(requests(id));
    const missing = await Promise.all(requests(MISSING));
    foreign.forEach((res, i) => {
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Note not found.');
      expect({ ...res.body, requestId: 0 }).toEqual({ ...missing[i].body, requestId: 0 });
    });
    const untouched = await api().get(`/api/notes/${id}`).set(bearer(owner.token));
    expect(untouched.body).toEqual(note);
  });

  it("§8.3 other users' notes never show in the list", async () => {
    const [a, b] = await Promise.all([newUser(app.base), newUser(app.base)]);
    await newNote(app.base, a.token, { title: 'Alpha note' });
    const list = await api().get('/api/notes').set(bearer(b.token));
    expect(list.body).toEqual({ items: [], page: 1, limit: 10, total: 0 });
  });

  it('R-USER-03 deleting an account removes all its notes', async () => {
    const user = await newUser(app.base);
    await newNote(app.base, user.token);
    await newNote(app.base, user.token);
    const store = app.app.get(Store);
    expect(store.notesOf(user.id)).toHaveLength(2);
    await api().delete('/api/users/me').set(bearer(user.token));
    expect(store.notesOf(user.id)).toHaveLength(0);
    const again = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect(again.status).toBe(401);
  });
});

describe('D.1 order of checks on note routes', () => {
  it('D.1 no login with a bad id gives 401', async () => {
    expect((await api().get('/api/notes/abc')).status).toBe(401);
  });

  it('D.1 a bad id with a bad body gives 400 A-60, not a body error', async () => {
    const user = await newUser(app.base);
    const res = await api()
      .put('/api/notes/abc')
      .set(bearer(user.token))
      .set('Content-Type', 'text/plain')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Note id must be a valid UUID.');
    const json = await api()
      .patch('/api/notes/abc')
      .set(bearer(user.token))
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(json.body.message).toBe('Note id must be a valid UUID.');
  });

  it('D.1 a wrong content type with a bad body gives 415, and invalid JSON gives INVALID_JSON, even for a missing note', async () => {
    const user = await newUser(app.base);
    const wrongType = await api()
      .put(`/api/notes/${MISSING}`)
      .set(bearer(user.token))
      .set('Content-Type', 'text/plain')
      .send('{bad');
    expect(wrongType.status).toBe(415);
    const bad = await api()
      .put(`/api/notes/${MISSING}`)
      .set(bearer(user.token))
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(bad.body.code).toBe('INVALID_JSON');
  });

  it("D.1 a bad body on a missing note gives 400, and on another user's note gives the same 400", async () => {
    const [owner, other] = await Promise.all([newUser(app.base), newUser(app.base)]);
    const note = await newNote(app.base, owner.token);
    const onMissing = await put(other.token, MISSING, { title: '' });
    const onForeign = await put(other.token, String(note.id), { title: '' });
    expect(onMissing.status).toBe(400);
    expect(onForeign.status).toBe(400);
    expect({ ...onForeign.body, requestId: 0 }).toEqual({ ...onMissing.body, requestId: 0 });
    const patchMissing = await patch(other.token, MISSING, {});
    const patchForeign = await patch(other.token, String(note.id), {});
    expect(patchMissing.body.message).toBe('Provide at least one field to update.');
    expect({ ...patchForeign.body, requestId: 0 }).toEqual({ ...patchMissing.body, requestId: 0 });
  });

  it("D.1 a valid body on another user's note gives 404", async () => {
    const [owner, other] = await Promise.all([newUser(app.base), newUser(app.base)]);
    const note = await newNote(app.base, owner.token);
    const res = await put(other.token, String(note.id), {
      title: 'x',
      description: '',
      category: 'Home',
      completed: false,
    });
    expect(res.status).toBe(404);
  });

  it('D.1 an unsupported method on a note path gives 405 before the login check', async () => {
    const res = await api().post(`/api/notes/${MISSING}`);
    expect(res.status).toBe(405);
    expect(res.headers.allow).toBe('GET, HEAD, PUT, PATCH, DELETE');
    expect((await api().delete('/api/notes')).headers.allow).toBe('GET, HEAD, POST');
  });
});

describe('§parallel two users working at once', () => {
  it("§parallel users creating and changing notes at the same time never see each other's data", async () => {
    const [a, b] = await Promise.all([newUser(app.base), newUser(app.base)]);
    const work = (user: { token: string }, label: string) =>
      Promise.all(
        Array.from({ length: 5 }, (_, i) => newNote(app.base, user.token, { title: `${label} ${i}` })),
      );
    const [notesA, notesB] = await Promise.all([work(a, 'A'), work(b, 'B')]);
    await Promise.all(notesA.map((n) => patch(a.token, String(n.id), { completed: true })));
    const [listA, listB] = await Promise.all([
      api().get('/api/notes?sort=title').set(bearer(a.token)),
      api().get('/api/notes?sort=title').set(bearer(b.token)),
    ]);
    expect(listA.body.items.map((n: { title: string }) => n.title)).toEqual([
      'A 0',
      'A 1',
      'A 2',
      'A 3',
      'A 4',
    ]);
    expect(listB.body.items.map((n: { title: string }) => n.title)).toEqual([
      'B 0',
      'B 1',
      'B 2',
      'B 3',
      'B 4',
    ]);
    expect(listA.body.items.every((n: { completed: boolean }) => n.completed)).toBe(true);
    expect(listB.body.items.some((n: { completed: boolean }) => n.completed)).toBe(false);
    expect(notesB).toHaveLength(5);
  });
});
