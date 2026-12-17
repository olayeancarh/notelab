import { hashPassword } from '../auth/password.js';
import type { Store } from './store.js';

/** 4.3: at every start the store holds the demo user with three notes. Share it only for reading. */
export async function seedDemoData(store: Store): Promise<void> {
  const demo = store.addUser({
    name: 'Demo User',
    email: 'demo@notelab.test',
    passwordHash: await hashPassword('demo-pass-123'),
  });
  // Created in this order, so the sequence numbers are 1, 2, 3.
  store.addNote(demo.id, { title: 'Buy milk', description: '', category: 'Home', completed: false });
  store.addNote(demo.id, { title: 'Plan sprint', description: '', category: 'Work', completed: true });
  store.addNote(demo.id, { title: 'Call mum', description: '', category: 'Personal', completed: false });
}
