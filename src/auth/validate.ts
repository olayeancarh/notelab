import { validationError } from '../common/errors.js';
import { LIMITS } from '../common/limits.js';
import type { MessageId } from '../common/messages-helpers.js';

type Body = Record<string, unknown>;
type Problem = { field: string; id: MessageId };

// The email rule of contract D.3, also printed in the README and in Swagger.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Table 7.4, name: A-30 when missing, not text or empty after trimming. A-31 when too short or too long. */
function nameProblem(value: unknown): Problem | undefined {
  if (typeof value !== 'string' || value.trim() === '') return { field: 'name', id: 'A-30' };
  const length = value.trim().length;
  if (length < LIMITS.nameMin || length > LIMITS.nameMax) return { field: 'name', id: 'A-31' };
  return undefined;
}

function emailProblem(value: unknown): Problem | undefined {
  if (value === undefined || (typeof value === 'string' && value.trim() === ''))
    return { field: 'email', id: 'A-32' };
  if (typeof value !== 'string') return { field: 'email', id: 'A-33' };
  const email = value.trim();
  if (email.length > LIMITS.emailMax || !EMAIL.test(email)) return { field: 'email', id: 'A-33' };
  return undefined;
}

function passwordProblem(value: unknown): Problem | undefined {
  if (value === undefined || value === '') return { field: 'password', id: 'A-35' };
  if (typeof value !== 'string' || value.length < LIMITS.passwordMin || value.length > LIMITS.passwordMax) {
    return { field: 'password', id: 'A-36' };
  }
  return undefined;
}

function check(problems: (Problem | undefined)[]): void {
  const found = problems.filter((p): p is Problem => p !== undefined);
  if (found.length > 0) throw validationError(found);
}

export function validateRegister(body: Body): { name: string; email: string; password: string } {
  check([nameProblem(body.name), emailProblem(body.email), passwordProblem(body.password)]);
  return {
    name: (body.name as string).trim(),
    email: normalizeEmail(body.email as string),
    password: body.password as string,
  };
}

/** Login checks only "missing or empty". Any other wrong value fails the login with 401 (7.4). */
export function validateLogin(body: Body): { email: string; password: string } {
  const problems: (Problem | undefined)[] = [
    body.email === undefined || (typeof body.email === 'string' && body.email.trim() === '')
      ? { field: 'email', id: 'A-32' }
      : undefined,
    body.password === undefined || body.password === '' ? { field: 'password', id: 'A-35' } : undefined,
  ];
  check(problems);
  return {
    email: typeof body.email === 'string' ? normalizeEmail(body.email) : '',
    password: typeof body.password === 'string' ? body.password : '',
  };
}

export function validateName(body: Body): string {
  check([nameProblem(body.name)]);
  return (body.name as string).trim();
}
