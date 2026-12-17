import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiResponse } from '@nestjs/swagger';

/** Documentation only: the shape of every error body (5.4). Never used for validation. */
export class ErrorBodyDoc {
  @ApiProperty({ example: 400 }) statusCode!: number;
  @ApiProperty({ example: 'Bad Request' }) error!: string;
  @ApiProperty({ example: 'Title is required.' }) message!: string;
  @ApiProperty({ description: 'Equals the X-Request-Id header of the same response' }) requestId!: string;
  @ApiProperty({
    required: false,
    description: 'Only on validation errors. Lists every problem found.',
    example: [{ field: 'title', message: 'Title is required.' }],
  })
  details?: { field: string; message: string }[];
}

const DESCRIPTIONS: Record<number, string> = {
  400: 'Validation error (a body or query check), or malformed JSON, which has its own shape',
  401: 'Not logged in, invalid token or expired token. Has WWW-Authenticate: Bearer',
  404: 'Not found',
  405: 'Method not allowed. Has an Allow header',
  409: 'Conflict',
  413: 'Request body is too large',
  415: 'Unsupported content type',
};

/** Adds one documented error response per status code. */
export const ApiErrors = (...statuses: number[]) =>
  applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, description: DESCRIPTIONS[status], type: ErrorBodyDoc }),
    ),
  );
