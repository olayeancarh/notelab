import { validationError } from '../common/errors.js';
import { LIMITS } from '../common/limits.js';
import type { MessageId } from '../common/messages-helpers.js';
import type { Category } from '../store/store.js';
import { CATEGORIES } from './validate-note.js';

export type Sort = 'createdAt' | '-createdAt' | 'title' | '-title';
const SORTS: readonly string[] = ['createdAt', '-createdAt', 'title', '-title'];

export interface ListQuery {
  category?: Category;
  completed?: boolean;
  archived: boolean;
  search?: string;
  sort: Sort;
  page: number;
  limit: number;
}

type RawQuery = Record<string, unknown>;

/**
 * Table 8.2, checked in the order category, completed, archived, search, sort, page, limit.
 * A key that is repeated (`?page=1&page=2`) arrives as an array and gives the message of its parameter.
 */
export function parseListQuery(query: RawQuery): ListQuery {
  const problems: { field: string; id: MessageId }[] = [];
  const value = (name: string): string | undefined | null => {
    const raw = query[name];
    if (raw === undefined) return undefined;
    return typeof raw === 'string' ? raw : null; // null: repeated, so always wrong
  };
  const boolean = (name: string, id: MessageId): boolean | undefined => {
    const raw = value(name);
    if (raw === undefined) return undefined;
    if (raw === 'true' || raw === 'false') return raw === 'true';
    problems.push({ field: name, id });
    return undefined;
  };
  const whole = (name: string, id: MessageId, max: number, fallback: number): number => {
    const raw = value(name);
    if (raw === undefined) return fallback;
    const n = raw !== null && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : 0;
    if (n >= 1 && n <= max) return n;
    problems.push({ field: name, id });
    return fallback;
  };

  const rawCategory = value('category');
  const category = rawCategory === undefined ? undefined : (rawCategory as Category);
  if (rawCategory !== undefined && !CATEGORIES.includes(category as Category))
    problems.push({ field: 'category', id: 'A-70' });
  const completed = boolean('completed', 'A-71');
  const archived = boolean('archived', 'A-72');
  const search = value('search') ?? undefined;
  if (
    query.search !== undefined &&
    (search === undefined || search.length < 1 || search.length > LIMITS.searchMax)
  ) {
    problems.push({ field: 'search', id: 'A-73' });
  }
  const rawSort = value('sort');
  if (rawSort !== undefined && !SORTS.includes(rawSort ?? '')) problems.push({ field: 'sort', id: 'A-74' });
  const page = whole('page', 'A-75', Number.MAX_SAFE_INTEGER, 1);
  const limit = whole('limit', 'A-76', LIMITS.pageSizeMax, LIMITS.pageSizeDefault);

  if (problems.length > 0) throw validationError(problems);
  return {
    category,
    completed,
    archived: archived ?? false,
    search,
    sort: (rawSort as Sort | undefined) ?? '-createdAt',
    page,
    limit,
  };
}
