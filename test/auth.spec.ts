import request from 'supertest';
import { bearer, FakeClock, newUser, PASSWORD, uniqueEmail } from './support/api.js';
import { startApp, type Running } from './support/start-app.js';

let app: Running;
let cookieApp: Running;
const clock = new FakeClock();
beforeAll(async () => {
  app = await startApp({}, { clock });
  cookieApp = await startApp({ authMode: 'cookie', tokenTtl: 120 });
});
afterAll(async () => {
  await app.stop();
  await cookieApp.stop();
});

const api = () => request(app.base);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function register(body: object) {
  return api().post('/api/auth/register').send(body);
}
const valid = () => ({ name: 'Ada Lovelace', email: uniqueEmail(), password: PASSWORD });

describe('R-AUTH-01 register', () => {
  it('R-AUTH-01 returns 201 with the user, without password and without Location, and does not log in', async () => {
    const email = uniqueEmail().toUpperCase();
    const res = await register({
      name: '  Ada Lovelace  ',
      email: `  ${email}  `,
      password: PASSWORD,
      id: 'x',
      createdAt: 'y',
    });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(['createdAt', 'email', 'id', 'name']);
    expect(res.body.id).toMatch(UUID);
    expect(res.body.name).toBe('Ada Lovelace');
    expect(res.body.email).toBe(email.toLowerCase());
    expect(res.body.createdAt).toMatch(ISO);
    expect(res.headers.location).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
  });

  it('A-30 a missing, blank or non-text name gives 400', async () => {
    for (const name of [undefined, '', '   ', 5, null, ['a']]) {
      const res = await register({ ...valid(), name });
      expect([name, res.status, res.body.message]).toEqual([name, 400, 'Name is required.']);
    }
  });

  it('A-31 a name shorter than 2 or longer than 40 after trimming gives 400', async () => {
    for (const name of ['A', ' A ', 'a'.repeat(41)]) {
      const res = await register({ ...valid(), name });
      expect([name, res.status, res.body.message]).toEqual([name, 400, 'Name must be 2 to 40 characters.']);
    }
    expect((await register({ ...valid(), name: 'Ab' })).status).toBe(201);
    expect((await register({ ...valid(), name: 'a'.repeat(40) })).status).toBe(201);
    expect((await register({ ...valid(), name: ` ${'a'.repeat(40)} ` })).status).toBe(201);
  });

  it('A-32 a missing or empty email gives 400', async () => {
    for (const email of [undefined, '', '   ']) {
      const res = await register({ ...valid(), email });
      expect([email, res.status, res.body.message]).toEqual([email, 400, 'Email is required.']);
    }
  });

  it('A-33 an email that is not text or not valid gives 400', async () => {
    const tooLong = `${'a'.repeat(250)}@b.test`;
    for (const email of [5, null, 'plain', 'a@b', 'a b@c.test', '@c.test', 'a@@c.test', tooLong]) {
      const res = await register({ ...valid(), email });
      expect([String(email).slice(0, 20), res.status, res.body.message]).toEqual([
        String(email).slice(0, 20),
        400,
        'Email must be a valid email address.',
      ]);
    }
  });

  it('A-35 a missing or empty password gives 400', async () => {
    for (const password of [undefined, '']) {
      const res = await register({ ...valid(), password });
      expect([password, res.status, res.body.message]).toEqual([password, 400, 'Password is required.']);
    }
  });

  it('A-36 a password that is not text, or shorter than 8 or longer than 64, gives 400', async () => {
    for (const password of [12345678, null, 'short', 'a'.repeat(65)]) {
      const res = await register({ ...valid(), password });
      expect([password, res.status, res.body.message]).toEqual([
        password,
        400,
        'Password must be 8 to 64 characters.',
      ]);
    }
    expect((await register({ ...valid(), password: 'a'.repeat(8) })).status).toBe(201);
    expect((await register({ ...valid(), password: 'a'.repeat(64) })).status).toBe(201);
    expect((await register({ ...valid(), password: '        ' })).status).toBe(201); // not trimmed
  });

  it('A-30 A-32 A-35 every problem is listed in details, in the order name, email, password', async () => {
    const res = await register({});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Name is required.');
    expect(res.body.details).toEqual([
      { field: 'name', message: 'Name is required.' },
      { field: 'email', message: 'Email is required.' },
      { field: 'password', message: 'Password is required.' },
    ]);
    const mixed = await register({ name: 'A', email: 'nope', password: 'x' });
    expect(mixed.body.details.map((d: { message: string }) => d.message)).toEqual([
      'Name must be 2 to 40 characters.',
      'Email must be a valid email address.',
      'Password must be 8 to 64 characters.',
    ]);
  });

  it('A-37 a second account with the same email, in any case, gives 409', async () => {
    const body = valid();
    expect((await register(body)).status).toBe(201);
    const res = await register({ ...body, email: body.email.toUpperCase() });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: 'Conflict',
      message: 'An account with this email already exists.',
    });
    expect(res.body.details).toBeUndefined();
  });

  it('A-37 the duplicate check runs only after every field is valid: 400 wins over 409', async () => {
    const body = valid();
    await register(body);
    const res = await register({ ...body, name: '' });
    expect(res.status).toBe(400);
  });

  it('INVALID_JSON A-11 A-12 register answers body errors in the order of D.1', async () => {
    const json = (body: string) =>
      api().post('/api/auth/register').set('Content-Type', 'application/json').send(body);
    expect((await json('{bad')).body).toEqual({
      code: 'INVALID_JSON',
      message: 'Request body is not valid JSON.',
    });
    expect((await json('[]')).body.message).toBe('Request body must be a JSON object.');
    const wrongType = await api().post('/api/auth/register').set('Content-Type', 'text/plain').send('{bad');
    expect(wrongType.status).toBe(415);
    expect(wrongType.body.message).toBe('Content-Type must be application/json.');
    const form = await api().post('/api/auth/register').type('form').send({ name: 'Ada' });
    expect(form.status).toBe(415);
  });

  it('A-30 an empty body counts as {} and lists all three problems', async () => {
    const res = await api().post('/api/auth/register');
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveLength(3);
  });
});

describe('R-AUTH-02 login', () => {
  it('R-AUTH-02 token mode returns token, expiresAt and user, and no cookie', async () => {
    const email = uniqueEmail();
    await register({ name: 'Ada', email, password: PASSWORD });
    const res = await api().post('/api/auth/login').send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['expiresAt', 'token', 'user']);
    expect(res.body.token).toMatch(TOKEN);
    expect(res.body.expiresAt).toBe(new Date(clock.now() + 3600 * 1000).toISOString());
    expect(res.body.user).toMatchObject({ name: 'Ada', email });
    expect(JSON.stringify(res.body.user)).not.toMatch(/password|hash/i);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('R-AUTH-02 a user can hold many tokens, and each login gives a new one', async () => {
    const email = uniqueEmail();
    await register({ name: 'Ada', email, password: PASSWORD });
    const login = () => api().post('/api/auth/login').send({ email, password: PASSWORD });
    const [a, b] = [await login(), await login()];
    expect(a.body.token).not.toBe(b.body.token);
    expect((await api().get('/api/users/me').set(bearer(a.body.token))).status).toBe(200);
    expect((await api().get('/api/users/me').set(bearer(b.body.token))).status).toBe(200);
  });

  it('R-AUTH-02 accepts form data, and ignores case and spaces around the email', async () => {
    const email = uniqueEmail();
    await register({ name: 'Ada', email, password: PASSWORD });
    const res = await api()
      .post('/api/auth/login')
      .type('form')
      .send({ email: ` ${email.toUpperCase()} `, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toMatch(TOKEN);
  });

  it('R-AUTH-02 the seed user can log in (4.3)', async () => {
    const res = await api()
      .post('/api/auth/login')
      .send({ email: 'demo@notelab.test', password: 'demo-pass-123' });
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('Demo User');
  });

  it('A-40 a wrong password and an unknown email give the same 401', async () => {
    const email = uniqueEmail();
    await register({ name: 'Ada', email, password: PASSWORD });
    const wrong = await api().post('/api/auth/login').send({ email, password: 'wrong-password' });
    const unknown = await api().post('/api/auth/login').send({ email: uniqueEmail(), password: PASSWORD });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ error: 'Unauthorized', message: 'Incorrect email or password.' });
      expect(res.headers['www-authenticate']).toBe('Bearer');
    }
    expect(unknown.status).toBe(wrong.status);
    const { requestId: unknownId, ...unknownBody } = unknown.body;
    const { requestId: wrongId, ...wrongBody } = wrong.body;
    expect(unknownId).toBeTruthy();
    expect(wrongId).toBeTruthy();
    expect(unknownBody).toEqual(wrongBody);
  });

  it('A-40 any other wrong value fails the login with 401, not 400 (7.4)', async () => {
    for (const body of [
      { email: 5, password: PASSWORD },
      { email: null, password: 'x' },
      { email: 'a@b.test', password: 5 },
    ]) {
      expect((await api().post('/api/auth/login').send(body)).status).toBe(401);
    }
  });

  it('A-32 A-35 a missing or empty field gives 400 with details in the order email, password', async () => {
    const res = await api().post('/api/auth/login').send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Email is required.');
    expect(res.body.details).toEqual([
      { field: 'email', message: 'Email is required.' },
      { field: 'password', message: 'Password is required.' },
    ]);
    expect((await api().post('/api/auth/login').send({ email: 'a@b.test', password: '' })).body.message).toBe(
      'Password is required.',
    );
    expect((await api().post('/api/auth/login').type('form').send({ email: '' })).status).toBe(400);
  });

  it('A-12 INVALID_JSON login answers body errors in the order of D.1', async () => {
    const wrongType = await api().post('/api/auth/login').set('Content-Type', 'text/plain').send('{bad');
    expect(wrongType.status).toBe(415);
    const bad = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(bad.body.code).toBe('INVALID_JSON');
  });
});

describe('§7.3 cookie mode', () => {
  const cookieApi = () => request(cookieApp.base);

  async function cookieLogin() {
    const email = uniqueEmail();
    await cookieApi().post('/api/auth/register').send({ name: 'Ada', email, password: PASSWORD });
    const res = await cookieApi().post('/api/auth/login').send({ email, password: PASSWORD });
    const cookie = String(res.headers['set-cookie']?.[0] ?? '');
    return { res, cookie, token: cookie.split(';')[0].split('=')[1], pair: cookie.split(';')[0] };
  }

  it('§7.3 login sets the cookie exactly as in 7.3 and puts no token in the body', async () => {
    const { res, cookie, token } = await cookieLogin();
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['expiresAt', 'user']);
    expect(token).toMatch(TOKEN);
    expect(cookie).toBe(`notelab_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=120`);
    expect(res.headers['set-cookie']).toHaveLength(1);
  });

  it('§7.3 the cookie proves the login, and Bearer works too', async () => {
    const { pair, token } = await cookieLogin();
    expect((await cookieApi().get('/api/users/me').set('Cookie', pair)).status).toBe(200);
    expect((await cookieApi().get('/api/users/me').set(bearer(token))).status).toBe(200);
  });

  it('§5.1 when both are present the header is used, not the cookie', async () => {
    const first = await cookieLogin();
    const second = await cookieLogin();
    const res = await cookieApi().get('/api/users/me').set('Cookie', first.pair).set(bearer(second.token));
    expect(res.body.id).toBe(second.res.body.user.id);
  });

  it('A-41 in token mode the cookie is not read', async () => {
    const { pair } = await cookieLogin();
    const res = await api().get('/api/users/me').set('Cookie', pair);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Authentication required.');
  });

  it('R-AUTH-03 logout clears the cookie exactly as in 7.3, and the token stops working', async () => {
    const { pair } = await cookieLogin();
    const res = await cookieApi().post('/api/auth/logout').set('Cookie', pair);
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toEqual([
      'notelab_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    ]);
    expect((await cookieApi().get('/api/users/me').set('Cookie', pair)).body.message).toBe('Invalid token.');
  });

  it('A-43 in cookie mode an expired token is tested through the Authorization header (contract D.4)', async () => {
    const short = await startApp({ authMode: 'cookie', tokenTtl: 10 }, { clock });
    const email = uniqueEmail();
    await request(short.base).post('/api/auth/register').send({ name: 'Ada', email, password: PASSWORD });
    const login = await request(short.base).post('/api/auth/login').send({ email, password: PASSWORD });
    const token = String(login.headers['set-cookie']?.[0]).split(';')[0].split('=')[1];
    clock.advance(10_000);
    const res = await request(short.base).get('/api/users/me').set(bearer(token));
    await short.stop();
    expect(res.body.message).toBe('Token has expired.');
  });
});

describe('R-AUTH-03 logout', () => {
  it('R-AUTH-03 returns 204, that token stops working at once, and other tokens keep working', async () => {
    const user = await newUser(app.base);
    const other = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const res = await api().post('/api/auth/logout').set(bearer(user.token));
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(res.headers['set-cookie']).toBeUndefined(); // token mode sets no cookie
    expect((await api().get('/api/users/me').set(bearer(user.token))).body.message).toBe('Invalid token.');
    expect((await api().get('/api/users/me').set(bearer(other.body.token))).status).toBe(200);
  });

  it('A-41 logout without a token gives 401', async () => {
    const res = await api().post('/api/auth/logout');
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
  });

  it('A-41 logout ignores a body, so there is no 415', async () => {
    const user = await newUser(app.base);
    const res = await api()
      .post('/api/auth/logout')
      .set(bearer(user.token))
      .set('Content-Type', 'text/plain')
      .send('x');
    expect(res.status).toBe(204);
  });
});
