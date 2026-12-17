import { MESSAGES } from './messages.generated.js';
import { TEXTS } from './texts.js';

export type TextId = keyof typeof TEXTS;
export type AuthMode = 'token' | 'cookie';

export interface User {
  id: string;
  name: string;
  email: string;
}

/** A UI text with its <markers> filled in. */
export function t(id: TextId, values: Record<string, string | number> = {}): string {
  return TEXTS[id].replace(/<(\w+)>/g, (marker, key: string) => String(values[key] ?? marker));
}

// ---- small DOM helpers ----

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} is missing from the page`);
  return element as T;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: (string | Node)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** Shows one message in a container: an error as role="alert", a success or progress text as role="status". */
export function showMessage(
  container: HTMLElement,
  kind: 'alert' | 'status',
  text: string,
  testId?: string,
): void {
  const message = el('p', { role: kind }, text);
  if (testId) message.dataset.testid = testId;
  container.replaceChildren(message);
}

export function clearMessage(container: HTMLElement): void {
  container.replaceChildren();
}

// ---- the login (9.2) ----

const TOKEN_KEY = 'notelab.token';
let authMode: AuthMode = 'token';

export const saveToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token);
const clearToken = (): void => localStorage.removeItem(TOKEN_KEY);
export const hasToken = (): boolean => localStorage.getItem(TOKEN_KEY) !== null;

export interface ApiResult {
  status: number;
  body: Record<string, unknown>;
}

/** Every call to the server goes through here: a fetch to a path under /api. */
export async function api(
  method: string,
  path: string,
  body?: unknown,
  options: { loginRequest?: boolean } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = localStorage.getItem(TOKEN_KEY);
  if (authMode === 'token' && token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  // Any 401 sends the user to the login page, and the failed page never shows (9.2).
  // The login request itself is the one 401 that stays on its page ("wrong password").
  if (response.status === 401 && !options.loginRequest) {
    if (authMode === 'token') clearToken();
    const expired = parsed.message === MESSAGES['A-43'];
    location.replace(expired ? '/login.html?expired=1' : '/login.html');
    return new Promise<ApiResult>(() => undefined); // never settles: nothing else runs on this page
  }
  return { status: response.status, body: parsed };
}

/** Asks the server which login mode it uses. Every page does this first. */
export async function loadAuthMode(): Promise<AuthMode> {
  try {
    const { body } = await api('GET', '/api/health');
    authMode = body.authMode === 'cookie' ? 'cookie' : 'token';
  } catch {
    authMode = 'token';
  }
  return authMode;
}

/** For every page except login and register: who is logged in. A 401 has already left the page. */
export async function requireSession(): Promise<User> {
  await loadAuthMode();
  const { body } = await api('GET', '/api/users/me');
  return body as unknown as User;
}

/** Logs out on the server, forgets the token, goes to the login page. */
export async function logOut(): Promise<void> {
  await api('POST', '/api/auth/logout');
  clearToken();
  location.assign('/login.html');
}

export function forgetLogin(): void {
  clearToken();
}
