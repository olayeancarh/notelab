import { Injectable } from '@nestjs/common';
import { toIso } from '../common/clock.js';
import { ApiError } from '../common/errors.js';
import { type NoteRecord, Store, type UserRecord } from '../store/store.js';
import { listNotes } from './list.js';
import type { ListQuery } from './list-query.js';
import type { NoteFields } from './validate-note.js';

@Injectable()
export class NotesService {
  constructor(private readonly store: Store) {}

  list(user: UserRecord, query: ListQuery): { items: NoteRecord[]; total: number } {
    return listNotes(this.store.notesOf(user.id), query);
  }

  create(user: UserRecord, fields: NoteFields): NoteRecord {
    return this.store.addNote(user.id, fields);
  }

  /**
   * 8.3: a note of another user answers exactly like a note that does not exist, so the API
   * never shows that someone else's note exists.
   */
  getOwned(user: UserRecord, id: string): NoteRecord {
    const note = this.store.findNote(id.toLowerCase());
    if (!note || note.ownerId !== user.id) throw new ApiError(404, 'A-61');
    return note;
  }

  change(user: UserRecord, id: string, fields: Partial<NoteFields>): NoteRecord {
    const note = this.getOwned(user, id);
    Object.assign(note, fields, { updatedAt: toIso(this.store.clock.now()) });
    return note;
  }

  remove(user: UserRecord, id: string): void {
    this.store.removeNote(this.getOwned(user, id).id);
  }
}
