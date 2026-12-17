import { Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Auth } from '../auth/auth.guard.js';
import type { AuthInfo } from '../auth/auth.service.js';
import { AcceptBody } from '../common/body-reader.js';
import { LIMITS } from '../common/limits.js';
import { ApiErrors } from '../common/swagger.js';
import { publicNote, type PublicNote } from '../store/store.js';
import { CreateNoteDoc, NoteDoc, NoteListDoc, ReplaceNoteDoc, UpdateNoteDoc } from './docs.js';
import { parseListQuery } from './list-query.js';
import { NotesService } from './notes.service.js';
import { validateNote, type NoteFields } from './validate-note.js';

const ID = ApiParam({
  name: 'id',
  format: 'uuid',
  description: 'Note id. A note of another user gives 404, as if it did not exist.',
});

@ApiTags('Notes')
@ApiBearerAuth()
@ApiCookieAuth('notelab_session')
@Controller('api/notes')
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Get()
  @ApiOperation({ summary: 'List your notes, with filters, sorting and paging' })
  @ApiQuery({ name: 'category', required: false, enum: ['Home', 'Work', 'Personal'] })
  @ApiQuery({ name: 'completed', required: false, enum: ['true', 'false'] })
  @ApiQuery({ name: 'archived', required: false, enum: ['true', 'false'], description: 'Default false' })
  @ApiQuery({
    name: 'search',
    required: false,
    description: `1 to ${LIMITS.searchMax} characters, matched without regard to case in title and description`,
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['createdAt', '-createdAt', 'title', '-title'],
    description: 'Default -createdAt',
  })
  @ApiQuery({ name: 'page', required: false, description: 'Whole number, 1 or more. Default 1' })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: `Whole number, 1 to ${LIMITS.pageSizeMax}. Default ${LIMITS.pageSizeDefault}`,
  })
  @ApiOkResponse({ type: NoteListDoc })
  @ApiErrors(400, 401)
  list(
    @Auth() auth: AuthInfo,
    @Req() req: Request,
  ): { items: PublicNote[]; page: number; limit: number; total: number } {
    const query = parseListQuery(req.query);
    const { items, total } = this.notes.list(auth.user, query);
    return { items: items.map(publicNote), page: query.page, limit: query.limit, total };
  }

  @Post()
  @AcceptBody('json')
  @ApiOperation({ summary: 'Create a note' })
  @ApiBody({ type: CreateNoteDoc })
  @ApiCreatedResponse({ type: NoteDoc })
  @ApiHeader({ name: 'Location', description: '/api/notes/<id>', required: false })
  @ApiErrors(400, 401, 413, 415)
  create(@Auth() auth: AuthInfo, @Req() req: Request, @Res({ passthrough: true }) res: Response): PublicNote {
    const note = this.notes.create(auth.user, validateNote(req.body, 'create') as NoteFields);
    res.setHeader('Location', `/api/notes/${note.id}`);
    return publicNote(note);
  }

  @Get(':id')
  @ID
  @ApiOperation({ summary: 'Get one note' })
  @ApiOkResponse({ type: NoteDoc })
  @ApiErrors(400, 401, 404)
  one(@Auth() auth: AuthInfo, @Param('id') id: string): PublicNote {
    return publicNote(this.notes.getOwned(auth.user, id));
  }

  @Put(':id')
  @AcceptBody('json')
  @ID
  @ApiOperation({ summary: 'Replace a note. All four fields are required.' })
  @ApiBody({ type: ReplaceNoteDoc })
  @ApiOkResponse({ type: NoteDoc })
  @ApiErrors(400, 401, 404, 413, 415)
  replace(@Auth() auth: AuthInfo, @Param('id') id: string, @Req() req: Request): PublicNote {
    const fields = validateNote(req.body, 'put') as NoteFields;
    return publicNote(this.notes.change(auth.user, id, fields));
  }

  @Patch(':id')
  @AcceptBody('json')
  @ID
  @ApiOperation({ summary: 'Change one or more fields. Fields that are not sent keep their values.' })
  @ApiBody({ type: UpdateNoteDoc })
  @ApiOkResponse({ type: NoteDoc })
  @ApiErrors(400, 401, 404, 413, 415)
  update(@Auth() auth: AuthInfo, @Param('id') id: string, @Req() req: Request): PublicNote {
    return publicNote(this.notes.change(auth.user, id, validateNote(req.body, 'patch')));
  }

  @Delete(':id')
  @HttpCode(204)
  @ID
  @ApiOperation({ summary: 'Delete a note. A second delete of the same note gives 404.' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401, 404)
  remove(@Auth() auth: AuthInfo, @Param('id') id: string): void {
    this.notes.remove(auth.user, id);
  }
}
