import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

/** A salted scrypt hash, stored as "salt:hash" (both base64). The password itself is never kept. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString('base64')}:${hash.toString('base64')}`;
}

/** A stored value that is not "salt:hash" in base64 is simply not a match. It never throws. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash, ...rest] = stored.split(':');
  if (!salt || !hash || rest.length > 0) return false;
  const expected = Buffer.from(hash, 'base64');
  if (expected.length === 0) return false;
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

const DUMMY_PASSWORD = 'not-a-real-password';

/** Same work as a real check, for an email that does not exist, so both failures take about as long. */
export async function spendHashingTime(): Promise<void> {
  await hashPassword(DUMMY_PASSWORD);
}
