import { ApiProperty } from '@nestjs/swagger';
import { LIMITS } from '../common/limits.js';

// Documentation only. These classes describe bodies for Swagger and are never used to validate.

export class AttachmentDoc {
  @ApiProperty({ example: 'notes.txt' }) filename!: string;
  @ApiProperty({ example: 1234 }) size!: number;
  @ApiProperty({ enum: ['text/plain', 'image/png', 'image/jpeg'] }) mimeType!: string;
  @ApiProperty({ example: '2026-12-17T10:15:30.123Z' }) uploadedAt!: string;
}

export class NoteDoc {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Buy milk' }) title!: string;
  @ApiProperty({ example: '' }) description!: string;
  @ApiProperty({ enum: ['Home', 'Work', 'Personal'] }) category!: string;
  @ApiProperty() completed!: boolean;
  @ApiProperty({ description: 'Read only. Changed by the archive route.' }) archived!: boolean;
  @ApiProperty({ type: [AttachmentDoc], description: 'Read only. Changed by the upload route.' })
  attachments!: AttachmentDoc[];
  @ApiProperty({ example: '2026-12-17T10:15:30.123Z' }) createdAt!: string;
  @ApiProperty({ example: '2026-12-17T10:15:30.123Z' }) updatedAt!: string;
}

export class NoteListDoc {
  @ApiProperty({ type: [NoteDoc] }) items!: NoteDoc[];
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 10 }) limit!: number;
  @ApiProperty({ description: 'Every matching note, not only the ones on this page' }) total!: number;
}

export class CreateNoteDoc {
  @ApiProperty({
    minLength: LIMITS.titleMin,
    maxLength: LIMITS.titleMax,
    example: 'Buy milk',
    description: 'Trimmed',
  })
  title!: string;
  @ApiProperty({ required: false, maxLength: LIMITS.descriptionMax, default: '' }) description?: string;
  @ApiProperty({ enum: ['Home', 'Work', 'Personal'] }) category!: string;
  @ApiProperty({ required: false, default: false, description: 'Must be a real JSON boolean' })
  completed?: boolean;
}

export class ReplaceNoteDoc {
  @ApiProperty({ minLength: LIMITS.titleMin, maxLength: LIMITS.titleMax }) title!: string;
  @ApiProperty({ maxLength: LIMITS.descriptionMax }) description!: string;
  @ApiProperty({ enum: ['Home', 'Work', 'Personal'] }) category!: string;
  @ApiProperty() completed!: boolean;
}

export class UpdateNoteDoc {
  @ApiProperty({ required: false, minLength: LIMITS.titleMin, maxLength: LIMITS.titleMax }) title?: string;
  @ApiProperty({ required: false, maxLength: LIMITS.descriptionMax }) description?: string;
  @ApiProperty({ required: false, enum: ['Home', 'Work', 'Personal'] }) category?: string;
  @ApiProperty({ required: false }) completed?: boolean;
}
