import { api, byId, clearMessage, forgetLogin, requireSession, showMessage, t } from './shared.js';

const user = await requireSession();
byId('loading').hidden = true;
byId('profile').hidden = false;

const nameInput = byId<HTMLInputElement>('name');
const nameMessages = byId('name-messages');
nameInput.value = user.name;

byId<HTMLFormElement>('name-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage(nameMessages);
  const { status, body } = await api('PATCH', '/api/users/me', { name: nameInput.value });
  if (status === 200) {
    nameInput.value = String(body.name);
    showMessage(nameMessages, 'status', t('U-83'));
  } else {
    showMessage(nameMessages, 'alert', String(body.message));
  }
});

const confirmBox = byId('delete-confirm');
byId('delete-account').addEventListener('click', () => (confirmBox.hidden = false));
byId('delete-no').addEventListener('click', () => (confirmBox.hidden = true));
byId('delete-yes').addEventListener('click', async () => {
  await api('DELETE', '/api/users/me');
  forgetLogin();
  location.assign('/login.html');
});
