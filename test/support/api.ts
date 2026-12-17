import request from 'supertest';
import type { Clock } from '../../src/common/clock.js';

/** A clock the test moves by hand, so token expiry needs no waiting. */
export class FakeClock implements Clock {
  constructor(public time = Date.parse('2026-12-17T10:00:00.000Z')) {}
  now(): number {
    return this.time;
  }
  advance(ms: number): void {
    this.time += ms;
  }
}

let counter = 0;
export const uniqueEmail = (): string => `user${Date.now()}-${counter++}@example.test`;
export const PASSWORD = 'correct-horse-1';
export const bearer = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}` });

export interface TestUser {
  id: string;
  name: string;
  email: string;
  password: string;
  token: string;
}

/** Registers a new user and logs in. Every test uses its own user, so tests never share data. */
export async function newUser(base: string, name = 'Test User'): Promise<TestUser> {
  const email = uniqueEmail();
  const registered = await request(base).post('/api/auth/register').send({ name, email, password: PASSWORD });
  const login = await request(base).post('/api/auth/login').send({ email, password: PASSWORD });
  return { id: registered.body.id, name, email, password: PASSWORD, token: login.body.token };
}

/** Creates a note through the API and returns it. */
export async function newNote(
  base: string,
  token: string,
  fields: object = {},
): Promise<Record<string, unknown>> {
  const res = await request(base)
    .post('/api/notes')
    .set(bearer(token))
    .send({ title: 'A note', category: 'Home', ...fields });
  return res.body;
}
