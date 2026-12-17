import { api, byId, el, requireSession, t } from './shared.js';

interface Note {
  title: string;
  description: string;
  category: string;
  completed: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

await requireSession();
const id = new URLSearchParams(location.search).get('id') ?? '';
const { status, body } = await api('GET', `/api/notes/${encodeURIComponent(id)}`);
byId('loading').hidden = true;

if (status !== 200) {
  // An unknown id, a foreign id and an id that is not a UUID all look the same.
  byId('not-found').hidden = false;
} else {
  const note = body as unknown as Note;
  const rows: [string, string][] = [
    [t('U-73'), note.description],
    [t('U-74'), note.category],
    [t('U-71'), note.createdAt],
    [t('U-72'), note.updatedAt],
  ];
  const list = el('dl');
  for (const [label, value] of rows) list.append(el('dt', {}, label), el('dd', {}, value));
  byId('note').replaceChildren(
    el('h1', {}, note.title),
    el('p', {}, note.completed ? t('U-60') : t('U-61')),
    list,
  );
  if (note.archived) byId('note').append(el('p', {}, t('U-62')));
}
