import { api, byId, clearMessage, loadAuthMode, showMessage } from './shared.js';

const messages = byId('messages');
await loadAuthMode();

byId<HTMLFormElement>('register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage(messages);
  const name = byId<HTMLInputElement>('name').value;
  const email = byId<HTMLInputElement>('email').value;
  const password = byId<HTMLInputElement>('password').value;
  const { status, body } = await api(
    'POST',
    '/api/auth/register',
    { name, email, password },
    { loginRequest: true },
  );

  if (status === 201) location.assign('/login.html?registered=1');
  else showMessage(messages, 'alert', String(body.message));
});
