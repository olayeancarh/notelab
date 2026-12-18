import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors.js';
import { Store, type UserRecord } from '../store/store.js';
import { hashPassword, spendHashingTime, verifyPassword } from './password.js';
import { normalizeEmail } from './validate.js';

// 7.2: an expired token still answers "expired" for 24 hours, then it counts as unknown.
const EXPIRED_TOKEN_KEPT_MS = 24 * 60 * 60 * 1000;

export interface AuthInfo {
  user: UserRecord;
  token: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly store: Store) {}

  /** Checks the token and says who it belongs to. The order of the 401 messages is 7.2. */
  authenticate(token: string | undefined): AuthInfo {
    if (!token) throw new ApiError(401, 'A-41');
    const record = this.store.findToken(token);
    if (!record) throw new ApiError(401, 'A-42');
    const now = this.store.clock.now();
    if (now >= record.expiresAt + EXPIRED_TOKEN_KEPT_MS) {
      this.store.removeToken(token);
      throw new ApiError(401, 'A-42');
    }
    if (now >= record.expiresAt) throw new ApiError(401, 'A-43');
    const user = this.store.findUser(record.userId);
    if (!user) throw new ApiError(401, 'A-42');
    return { user, token };
  }

  async register(input: { name: string; email: string; password: string }): Promise<UserRecord> {
    // The duplicate check runs only after every field is valid (7.4).
    if (this.store.findUserByEmail(input.email)) throw new ApiError(409, 'A-37');
    const passwordHash = await hashPassword(input.password);
    // Another request may have taken the email while the hash was computed.
    if (this.store.findUserByEmail(input.email)) throw new ApiError(409, 'A-37');
    return this.store.addUser({ name: input.name, email: input.email, passwordHash });
  }

  /** The same 401 for an unknown email and a wrong password. */
  async login(email: string, password: string, ttlSeconds: number) {
    const user = this.store.findUserByEmail(normalizeEmail(email));
    if (!user) {
      await spendHashingTime();
      throw new ApiError(401, 'A-40');
    }
    if (!(await verifyPassword(password, user.passwordHash))) throw new ApiError(401, 'A-40');
    return { user, ...this.store.addToken(user.id, ttlSeconds) };
  }

  logout(token: string): void {
    this.store.removeToken(token);
  }
}
