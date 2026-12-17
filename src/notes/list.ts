import type { NoteRecord } from '../store/store.js';
import type { ListQuery } from './list-query.js';

/** Both texts are lower-cased and compared with < : no locale, so every machine gives the same order. */
const lower = (text: string): string => text.toLowerCase();

/**
 * Filters, sorts and pages the notes of one user (8.2). Equal values are ordered by the sequence
 * number, in the direction of the sort (contract D.3), so the order is the same even when notes are
 * created in the same millisecond.
 */
export function listNotes(notes: NoteRecord[], query: ListQuery): { items: NoteRecord[]; total: number } {
  const search = query.search === undefined ? undefined : lower(query.search);
  const matching = notes.filter(
    (note) =>
      note.archived === query.archived &&
      (query.category === undefined || note.category === query.category) &&
      (query.completed === undefined || note.completed === query.completed) &&
      (search === undefined ||
        lower(note.title).includes(search) ||
        lower(note.description).includes(search)),
  );

  const descending = query.sort.startsWith('-');
  const byTitle = query.sort.endsWith('title');
  matching.sort((a, b) => {
    const x = byTitle ? lower(a.title) : a.createdAt;
    const y = byTitle ? lower(b.title) : b.createdAt;
    const order = x < y ? -1 : x > y ? 1 : a.seq - b.seq;
    return descending ? -order : order;
  });

  const start = (query.page - 1) * query.limit;
  return { items: matching.slice(start, start + query.limit), total: matching.length };
}
