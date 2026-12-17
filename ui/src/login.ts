import { api, byId, clearMessage, loadAuthMode, saveToken, showMessage, t } from './shared.js';

const messages = byId('messages');
const params = new URLSearchParams(location.search);
const mode = await loadAuthMode();

if (params.get('expired') === '1') showMessage(messages, 'alert', t('U-07'), 'login-alert');
else if (params.get('registered') === '1') showMessage(messages, 'status', t('U-08'));

byId<HTMLFormElement>('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage(messages);
  const email = byId<HTMLInputElement>('email').value;
  const password = byId<HTMLInputElement>('password').value;
  const { status, body } = await api('POST', '/api/auth/login', { email, password }, { loginRequest: true });

  if (status === 200) {
    if (mode === 'token') saveToken(String(body.token));
    location.assign('/notes.html');
  } else if (status === 401) {
    showMessage(messages, 'alert', t('U-06'), 'login-alert');
  } else {
    showMessage(messages, 'alert', String(body.message), 'login-alert');
  }
});
