import { ApiError, validationError } from '../common/errors.js';
import { LIMITS } from '../common/limits.js';
import type { MessageId } from '../common/messages-helpers.js';
import type { Category } from '../store/store.js';

export const CATEGORIES: readonly Category[] = ['Home', 'Work', 'Personal'];
const FIELDS = ['title', 'description', 'category', 'completed'] as const;

export interface NoteFields {
  title: string;
  description: string;
  category: Category;
  completed: boolean;
}

/** POST creates, PUT replaces everything, PATCH changes only the fields that are sent. */
export type NoteMode = 'create' | 'put' | 'patch';

/**
 * Table 8.6. Fields are checked in the order title, description, category, completed, and every
 * problem is listed. "Missing" means the key is absent: null or any other value counts as present
 * and wrong (contract D.3). Returns only the fields that were sent, plus the defaults of POST.
 */
export function validateNote(body: Record<string, unknown>, mode: NoteMode): Partial<NoteFields> {
  const sent = (field: string): boolean => Object.hasOwn(body, field);
  if (mode === 'patch' && !FIELDS.some(sent)) throw new ApiError(400, 'A-62');

  const problems: { field: string; id: MessageId }[] = [];
  const add = (field: string, id: MessageId): number => problems.push({ field, id });

  const title = body.title;
  if (!sent('title')) {
    if (mode !== 'patch') add('title', 'A-50');
  } else if (typeof title !== 'string') add('title', 'A-51');
  else if (title.trim() === '') add('title', 'A-50');
  else if (title.trim().length > LIMITS.titleMax) add('title', 'A-52');

  const description = body.description;
  if (!sent('description')) {
    if (mode === 'put') add('description', 'A-53');
  } else if (typeof description !== 'string' || description.length > LIMITS.descriptionMax)
    add('description', 'A-54');

  const category = body.category;
  if (!sent('category')) {
    if (mode !== 'patch') add('category', 'A-55');
  } else if (!CATEGORIES.includes(category as Category)) add('category', 'A-56');

  const completed = body.completed;
  if (!sent('completed')) {
    if (mode === 'put') add('completed', 'A-57');
  } else if (typeof completed !== 'boolean') add('completed', 'A-58');

  if (problems.length > 0) throw validationError(problems);

  const fields: Partial<NoteFields> = {};
  if (sent('title')) fields.title = (title as string).trim();
  if (sent('description')) fields.description = description as string;
  else if (mode === 'create') fields.description = '';
  if (sent('category')) fields.category = category as Category;
  if (sent('completed')) fields.completed = completed as boolean;
  else if (mode === 'create') fields.completed = false;
  return fields;
}
