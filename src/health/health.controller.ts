import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.guard.js';
import { OPTIONS } from '../common/tokens.js';
import type { AuthMode, Options } from '../options.js';
import { VERSION } from '../version.js';

export class HealthDoc {
  @ApiProperty({ example: 'NoteLab' }) name!: string;
  @ApiProperty({ example: 'ok' }) status!: string;
  @ApiProperty({ example: '1.0.0' }) version!: string;
  @ApiProperty({ enum: ['token', 'cookie'] }) authMode!: AuthMode;
  @ApiProperty({ example: 3600 }) tokenTtlSeconds!: number;
}

@ApiTags('System')
@Public()
@Controller('api/health')
export class HealthController {
  constructor(@Inject(OPTIONS) private readonly options: Options) {}

  @Get()
  @ApiOperation({ summary: 'Health check. No login needed. The UI reads authMode from here.' })
  @ApiOkResponse({ type: HealthDoc })
  health(): HealthDoc {
    return {
      name: 'NoteLab',
      status: 'ok',
      version: VERSION,
      authMode: this.options.authMode,
      tokenTtlSeconds: this.options.tokenTtl,
    };
  }
}
