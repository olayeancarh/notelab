import request from 'supertest';
import { bearer, FakeClock, newUser, PASSWORD, uniqueEmail } from './support/api.js';
import { startApp, type Running } from './support/start-app.js';

let app: Running;
const clock = new FakeClock();
beforeAll(async () => {
  app = await startApp({ tokenTtl: 10 }, { clock });
});
afterAll(async () => {
  await app.stop();
});

const api = () => request(app.base);
const patch = (token: string, body: object) => api().patch('/api/users/me').set(bearer(token)).send(body);

describe('R-USER-01 the current user', () => {
  it('R-USER-01 returns the user without a password', async () => {
    const user = await newUser(app.base, 'Ada Lovelace');
    const res = await api().get('/api/users/me').set(bearer(user.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      name: 'Ada Lovelace',
      email: user.email,
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
  });

  it('A-41 no token, or anything but a Bearer token, gives 401 with WWW-Authenticate', async () => {
    for (const authorization of [undefined, 'Basic abc', 'Bearer', 'Bearer ', 'Token abc']) {
      const req = api().get('/api/users/me');
      const res = await (authorization ? req.set('Authorization', authorization) : req);
      expect([authorization, res.status, res.body.message]).toEqual([
        authorization,
        401,
        'Authentication required.',
      ]);
      expect(res.headers['www-authenticate']).toBe('Bearer');
    }
  });

  it('A-42 an unknown token gives 401', async () => {
    const res = await api().get('/api/users/me').set(bearer('not-a-real-token'));
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid token.');
  });

  it('A-42 a token of a deleted user gives 401', async () => {
    const user = await newUser(app.base);
    await api().delete('/api/users/me').set(bearer(user.token));
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.message).toBe('Invalid token.');
  });
});

describe('A-43 token expiry (7.2)', () => {
  it('A-43 a token works until the moment it expires, then gives "Token has expired."', async () => {
    const user = await newUser(app.base);
    clock.advance(9_999);
    expect((await api().get('/api/users/me').set(bearer(user.token))).status).toBe(200);
    clock.advance(1);
    const res = await api().get('/api/users/me').set(bearer(user.token));
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Token has expired.');
  });

  it('A-43 an expired token keeps giving A-43 for 24 hours, then A-42', async () => {
    const user = await newUser(app.base);
    clock.advance(10_000);
    clock.advance(24 * 3600 * 1000 - 1);
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.message).toBe(
      'Token has expired.',
    );
    clock.advance(1);
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.message).toBe('Invalid token.');
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.message).toBe('Invalid token.');
  });

  it('A-43 a new login after expiry gives a working token', async () => {
    const user = await newUser(app.base);
    clock.advance(10_000);
    const login = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect((await api().get('/api/users/me').set(bearer(login.body.token))).status).toBe(200);
  });

  it('A-43 logout of an expired token gives 401 A-43', async () => {
    const user = await newUser(app.base);
    clock.advance(10_000);
    const res = await api().post('/api/auth/logout').set(bearer(user.token));
    expect(res.body.message).toBe('Token has expired.');
  });
});

describe('R-USER-02 change the name', () => {
  it('R-USER-02 returns the updated user, with the name trimmed, and ignores other fields', async () => {
    const user = await newUser(app.base);
    const res = await patch(user.token, { name: '  Grace Hopper ', email: 'x@y.test', id: 'nope' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, name: 'Grace Hopper', email: user.email });
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.name).toBe('Grace Hopper');
  });

  it('A-38 a body with no name gives 400, without details', async () => {
    const user = await newUser(app.base);
    for (const body of [{}, { email: 'x@y.test' }]) {
      const res = await patch(user.token, body);
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Provide a name to update.');
      expect(res.body.details).toBeUndefined();
    }
  });

  it('A-30 A-31 a bad name gives 400 with details', async () => {
    const user = await newUser(app.base);
    const blank = await patch(user.token, { name: '  ' });
    expect(blank.body.message).toBe('Name is required.');
    expect(blank.body.details).toEqual([{ field: 'name', message: 'Name is required.' }]);
    expect((await patch(user.token, { name: null })).body.message).toBe('Name is required.');
    expect((await patch(user.token, { name: 'A' })).body.message).toBe('Name must be 2 to 40 characters.');
    expect((await patch(user.token, { name: 'a'.repeat(41) })).status).toBe(400);
  });

  it('D.1 not logged in wins over a wrong content type and over a bad body', async () => {
    const res = await api().patch('/api/users/me').set('Content-Type', 'text/plain').send('{bad');
    expect(res.status).toBe(401);
    const json = await api().patch('/api/users/me').set('Content-Type', 'application/json').send('{bad');
    expect(json.status).toBe(401);
  });

  it('D.1 a wrong content type with a bad body gives 415, and invalid JSON gives INVALID_JSON', async () => {
    const user = await newUser(app.base);
    const wrongType = await api()
      .patch('/api/users/me')
      .set(bearer(user.token))
      .set('Content-Type', 'text/plain')
      .send('{bad');
    expect(wrongType.status).toBe(415);
    const bad = await api()
      .patch('/api/users/me')
      .set(bearer(user.token))
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(bad.body.code).toBe('INVALID_JSON');
    const array = await api()
      .patch('/api/users/me')
      .set(bearer(user.token))
      .set('Content-Type', 'application/json')
      .send('[]');
    expect(array.body.message).toBe('Request body must be a JSON object.');
  });
});

describe('R-USER-03 delete the account', () => {
  it('R-USER-03 returns 204 and removes the user and all tokens at once', async () => {
    const user = await newUser(app.base);
    const second = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const res = await api().delete('/api/users/me').set(bearer(user.token));
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    for (const token of [user.token, second.body.token]) {
      expect((await api().get('/api/users/me').set(bearer(token))).body.message).toBe('Invalid token.');
    }
    const login = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    expect(login.body.message).toBe('Incorrect email or password.');
  });

  it('R-USER-03 the email can be registered again, and other users are not touched', async () => {
    const user = await newUser(app.base);
    const other = await newUser(app.base);
    await api().delete('/api/users/me').set(bearer(user.token));
    const again = await api()
      .post('/api/auth/register')
      .send({ name: 'Back', email: user.email, password: PASSWORD });
    expect(again.status).toBe(201);
    expect((await api().get('/api/users/me').set(bearer(other.token))).status).toBe(200);
  });

  it('A-41 deleting without a token gives 401', async () => {
    expect((await api().delete('/api/users/me')).status).toBe(401);
  });
});

describe('§parallel two users working at once', () => {
  it('§parallel users never see or change each other', async () => {
    const [a, b] = await Promise.all([newUser(app.base, 'Alpha User'), newUser(app.base, 'Beta User')]);
    await Promise.all([patch(a.token, { name: 'Alpha Two' }), patch(b.token, { name: 'Beta Two' })]);
    const [ra, rb] = await Promise.all([
      api().get('/api/users/me').set(bearer(a.token)),
      api().get('/api/users/me').set(bearer(b.token)),
    ]);
    expect(ra.body).toMatchObject({ id: a.id, name: 'Alpha Two', email: a.email });
    expect(rb.body).toMatchObject({ id: b.id, name: 'Beta Two', email: b.email });
  });

  it('§parallel two registrations of the same email at once give one 201 and one 409', async () => {
    const email = uniqueEmail();
    const results = await Promise.all(
      [1, 2].map(() => api().post('/api/auth/register').send({ name: 'Racer', email, password: PASSWORD })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});
