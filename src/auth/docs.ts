import { ApiProperty } from '@nestjs/swagger';
import { LIMITS } from '../common/limits.js';

// Documentation only. These classes describe bodies for Swagger and are never used to validate.

export class UserDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Demo User' }) name!: string;
  @ApiProperty({ example: 'demo@notelab.test' }) email!: string;
  @ApiProperty({ example: '2026-12-17T10:15:30.123Z' }) createdAt!: string;
}

export class RegisterDoc {
  @ApiProperty({ minLength: LIMITS.nameMin, maxLength: LIMITS.nameMax, example: 'Ada Lovelace' })
  name!: string;
  @ApiProperty({
    maxLength: LIMITS.emailMax,
    example: 'ada@example.test',
    description: 'Trimmed and stored in lower case. Must be unique.',
  })
  email!: string;
  @ApiProperty({ minLength: LIMITS.passwordMin, maxLength: LIMITS.passwordMax, example: 'a-long-password' })
  password!: string;
}

export class LoginDoc {
  @ApiProperty({ example: 'demo@notelab.test' }) email!: string;
  @ApiProperty({ example: 'demo-pass-123' }) password!: string;
}

export class LoginResponseDoc {
  @ApiProperty({
    required: false,
    description: 'Token mode only. In cookie mode the token is in the Set-Cookie header.',
  })
  token?: string;
  @ApiProperty({ example: '2026-12-17T11:15:30.123Z' }) expiresAt!: string;
  @ApiProperty({ type: UserDoc }) user!: UserDoc;
}

export class UpdateNameDoc {
  @ApiProperty({ minLength: LIMITS.nameMin, maxLength: LIMITS.nameMax, example: 'Ada King' }) name!: string;
}
