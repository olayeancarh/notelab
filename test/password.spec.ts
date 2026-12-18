import { hashPassword, verifyPassword } from '../src/auth/password.js';

describe('passwords', () => {
  it('a stored hash matches its password and nothing else', async () => {
    const stored = await hashPassword('secret-pass-1');
    expect(await verifyPassword('secret-pass-1', stored)).toBe(true);
    expect(await verifyPassword('secret-pass-2', stored)).toBe(false);
  });

  it.each(['', 'no-colon', ':', 'salt:', ':hash', 'a:b:c', 'c2FsdA==:'])(
    'a malformed stored value %j is not a match and does not throw',
    async (stored) => {
      await expect(verifyPassword('secret-pass-1', stored)).resolves.toBe(false);
    },
  );
});
