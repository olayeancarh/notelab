import { api, byId, clearMessage, el, logOut, requireSession, showMessage, t } from './shared.js';
import { clearStatusOnNextAction } from './status.js';

interface Note {
  id: string;
  title: string;
  description: string;
  category: string;
  completed: boolean;
}

interface NoteList {
  items: Note[];
  page: number;
  limit: number;
  total: number;
}
const CATEGORIES = ['Home', 'Work', 'Personal'];
let page = 1;

const user = await requireSession();
byId('signed-in').textContent = t('U-20', { name: user.name });
byId('page').hidden = false;

// ---- the list ----

function filterQuery(): string {
  const params = new URLSearchParams();
  const category = byId<HTMLSelectElement>('filter-category').value;
  if (category) params.set('category', category);
  // A checked box shows every note. An unchecked box hides the completed ones.
  if (!byId<HTMLInputElement>('filter-completed').checked) params.set('completed', 'false');
  const search = byId<HTMLInputElement>('filter-search').value;
  if (search) params.set('search', search);
  params.set('page', String(page));
  return params.toString();
}

const filtersAreDefault = (): boolean =>
  byId<HTMLSelectElement>('filter-category').value === '' &&
  byId<HTMLInputElement>('filter-completed').checked &&
  byId<HTMLInputElement>('filter-search').value === '';

type View = 'loading' | 'error' | 'list';

function setView(view: View): void {
  byId('loading').hidden = view !== 'loading';
  byId('list-error').hidden = view !== 'error';
  if (view !== 'list') {
    byId('count').hidden = true;
    byId('empty').hidden = true;
    byId('pagination').hidden = true;
    byId('notes').replaceChildren();
  }
}

/** After every change the list is read again from the server. The page never guesses. */
async function loadNotes(): Promise<void> {
  setView('loading');
  let result;
  try {
    result = await api('GET', `/api/notes?${filterQuery()}`);
  } catch {
    setView('error'); // a network error
    return;
  }
  if (result.status !== 200) {
    setView('error');
    return;
  }
  const list = result.body as unknown as NoteList;
  const pages = Math.max(1, Math.ceil(list.total / list.limit));
  if (list.items.length === 0 && list.total > 0 && page > pages) {
    page = pages; // the last note of the last page was deleted
    return loadNotes();
  }
  renderList(list, pages);
}

function renderList(list: NoteList, pages: number): void {
  setView('list');
  const count = byId('count');
  count.textContent =
    list.total === 0 ? t('U-46') : list.total === 1 ? t('U-45') : t('U-44', { n: list.total });
  count.hidden = false;

  const empty = byId('empty');
  empty.hidden = list.total > 0;
  if (list.total === 0) empty.textContent = filtersAreDefault() ? t('U-48') : t('U-49');

  byId('notes').replaceChildren(...list.items.map(renderNote));

  byId('pagination').hidden = list.total <= list.limit;
  byId<HTMLButtonElement>('previous').disabled = list.page <= 1;
  byId<HTMLButtonElement>('next').disabled = list.page >= pages;
  byId('page-text').textContent = t('U-54', { page: list.page, pages });
}

// ---- one note: show, edit, delete ----

function renderNote(note: Note): HTMLElement {
  const titleId = `note-title-${note.id}`;
  const card = el('article', { 'aria-labelledby': titleId, 'data-testid': 'note-card' });

  const completed = el('input', { type: 'checkbox' });
  completed.checked = note.completed;
  completed.addEventListener('change', async () => {
    await api('PATCH', `/api/notes/${note.id}`, { completed: completed.checked });
    await loadNotes();
  });

  const edit = el('button', { type: 'button' }, t('U-37'));
  edit.addEventListener('click', () => card.replaceWith(renderEditForm(note)));
  const remove = el('button', { type: 'button' }, t('U-38'));
  const confirm = renderDeleteConfirm(note);
  remove.addEventListener('click', () => (confirm.hidden = false));

  card.append(
    el('h3', { id: titleId }, note.title),
    el('p', {}, note.description),
    el('p', {}, note.category),
    el('label', { class: 'inline' }, completed, t('U-35')),
    el('div', {}, el('a', { href: `/note.html?id=${note.id}` }, t('U-36')), edit, remove),
    confirm,
  );
  return card;
}

function renderDeleteConfirm(note: Note): HTMLElement {
  const textId = `delete-text-${note.id}`;
  const yes = el('button', { type: 'button' }, t('U-42'));
  const no = el('button', { type: 'button', class: 'secondary' }, t('U-43'));
  const box = el(
    'div',
    { class: 'confirm', role: 'group', 'aria-labelledby': textId },
    el('p', { id: textId }, t('U-41', { title: note.title })),
    yes,
    no,
  );
  box.hidden = true;
  no.addEventListener('click', () => (box.hidden = true));
  yes.addEventListener('click', async () => {
    await api('DELETE', `/api/notes/${note.id}`);
    await loadNotes();
  });
  return box;
}

function categorySelect(id: string, selected: string): HTMLSelectElement {
  const select = el('select', { id }, ...CATEGORIES.map((c) => el('option', { value: c }, c)));
  select.value = selected;
  return select;
}

function renderEditForm(note: Note): HTMLElement {
  const title = el('input', { id: `edit-title-${note.id}`, type: 'text' });
  title.value = note.title;
  const description = el('textarea', { id: `edit-description-${note.id}`, rows: '3' });
  description.value = note.description;
  const category = categorySelect(`edit-category-${note.id}`, note.category);
  const completed = el('input', { type: 'checkbox' });
  completed.checked = note.completed;
  const messages = el('div');

  const form = el(
    'form',
    { novalidate: '' },
    el('label', { for: title.id }, t('U-25')),
    title,
    el('label', { for: description.id }, t('U-26')),
    description,
    el('label', { for: category.id }, t('U-27')),
    category,
    el('label', { class: 'inline' }, completed, t('U-35')),
    el('div', {}, el('button', { type: 'submit' }, t('U-39')), cancelButton()),
    messages,
  );
  function cancelButton(): HTMLButtonElement {
    const cancel = el('button', { type: 'button', class: 'secondary' }, t('U-40'));
    cancel.addEventListener('click', () => form.replaceWith(renderNote(note)));
    return cancel;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { status, body } = await api('PUT', `/api/notes/${note.id}`, {
      title: title.value,
      description: description.value,
      category: category.value,
      completed: completed.checked,
    });
    if (status === 200) await loadNotes();
    else showMessage(messages, 'alert', String(body.message));
  });
  return form;
}

// ---- the page's own controls ----

// "Note added." goes away on the next action. Capture phase: it runs before the action's own handler.
clearStatusOnNextAction(byId('new-note-messages'), document);

byId('logout').addEventListener('click', () => void logOut());

byId<HTMLFormElement>('new-note').addEventListener('submit', async (event) => {
  event.preventDefault();
  const messages = byId('new-note-messages');
  clearMessage(messages);
  const title = byId<HTMLInputElement>('new-title');
  const description = byId<HTMLTextAreaElement>('new-description');
  const category = byId<HTMLSelectElement>('new-category');
  const { status, body } = await api('POST', '/api/notes', {
    title: title.value,
    description: description.value,
    category: category.value,
  });
  if (status === 201) {
    title.value = '';
    description.value = '';
    category.value = 'Home';
    showMessage(messages, 'status', t('U-29'));
    page = 1;
    await loadNotes();
  } else {
    showMessage(messages, 'alert', String(body.message));
  }
});

byId('apply-filters').addEventListener('click', () => {
  page = 1;
  void loadNotes();
});
byId('retry').addEventListener('click', () => void loadNotes());
byId('previous').addEventListener('click', () => {
  page -= 1;
  void loadNotes();
});
byId('next').addEventListener('click', () => {
  page += 1;
  void loadNotes();
});

await loadNotes();
