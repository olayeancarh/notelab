import { api, hasToken, loadAuthMode } from './shared.js';

// "/" goes to the notes page when logged in, and to the login page otherwise.
const mode = await loadAuthMode();
if (mode === 'token' && !hasToken()) {
  location.replace('/login.html');
} else {
  const { status } = await api('GET', '/api/users/me'); // a 401 goes to the login page by itself
  location.replace(status === 200 ? '/notes.html' : '/login.html');
}
