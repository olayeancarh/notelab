import { randomBytes, randomUUID } from 'node:crypto';
import { type Clock, toIso } from '../common/clock.js';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export type Category = 'Home' | 'Work' | 'Personal';

/** Facts about an uploaded file (8.5). The content is never kept. */
export interface Attachment {
  filename: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
}

/** A note as the store keeps it. `ownerId` and `seq` stay on the server and are never returned. */
export interface NoteRecord {
  id: string;
  ownerId: string;
  seq: number;
  title: string;
  description: string;
  category: Category;
  completed: boolean;
  archived: boolean;
  attachments: Attachment[];
  createdAt: string;
  updatedAt: string;
}

export interface TokenRecord {
  userId: string;
  expiresAt: number;
}

/** What a client sees of a user (4.1). The password hash never leaves the store. */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export function publicUser(user: UserRecord): PublicUser {
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt };
}

/** What a client sees of a note (4.2). */
export type PublicNote = Omit<NoteRecord, 'ownerId' | 'seq'>;

export function publicNote(note: NoteRecord): PublicNote {
  return {
    id: note.id,
    title: note.title,
    description: note.description,
    category: note.category,
    completed: note.completed,
    archived: note.archived,
    attachments: note.attachments,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

/**
 * All data of the app, in memory. There is one Store per app, so two apps never share data.
 * Node runs one request step at a time, so no locking is needed.
 */
export class Store {
  private readonly users = new Map<string, UserRecord>();
  private readonly userIdByEmail = new Map<string, string>();
  private readonly tokens = new Map<string, TokenRecord>();
  private readonly notes = new Map<string, NoteRecord>();
  private nextSeq = 1;

  constructor(readonly clock: Clock) {}

  addUser(input: { name: string; email: string; passwordHash: string }): UserRecord {
    const user: UserRecord = { id: randomUUID(), createdAt: toIso(this.clock.now()), ...input };
    this.users.set(user.id, user);
    this.userIdByEmail.set(user.email, user.id);
    return user;
  }

  /** The email must already be trimmed and lower case. */
  findUserByEmail(email: string): UserRecord | undefined {
    const id = this.userIdByEmail.get(email);
    return id ? this.users.get(id) : undefined;
  }

  findUser(id: string): UserRecord | undefined {
    return this.users.get(id);
  }

  /** Removes the user and every token of the user. */
  removeUser(id: string): void {
    const user = this.users.get(id);
    if (!user) return;
    this.users.delete(id);
    this.userIdByEmail.delete(user.email);
    for (const [token, record] of this.tokens) if (record.userId === id) this.tokens.delete(token);
    for (const [noteId, note] of this.notes) if (note.ownerId === id) this.notes.delete(noteId);
  }

  /** 4.4: the sequence number grows by one for every note, and decides the order of equal values. */
  addNote(
    ownerId: string,
    fields: Pick<NoteRecord, 'title' | 'description' | 'category' | 'completed'>,
  ): NoteRecord {
    const now = toIso(this.clock.now());
    const note: NoteRecord = {
      id: randomUUID(),
      ownerId,
      seq: this.nextSeq++,
      ...fields,
      archived: false,
      attachments: [],
      createdAt: now,
      updatedAt: now,
    };
    this.notes.set(note.id, note);
    return note;
  }

  findNote(id: string): NoteRecord | undefined {
    return this.notes.get(id);
  }

  notesOf(ownerId: string): NoteRecord[] {
    return [...this.notes.values()].filter((note) => note.ownerId === ownerId);
  }

  removeNote(id: string): void {
    this.notes.delete(id);
  }

  /** 7.2: 32 random bytes, base64url. Not a JWT. */
  addToken(userId: string, ttlSeconds: number): { token: string; expiresAt: number } {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = this.clock.now() + ttlSeconds * 1000;
    this.tokens.set(token, { userId, expiresAt });
    return { token, expiresAt };
  }

  findToken(token: string): TokenRecord | undefined {
    return this.tokens.get(token);
  }

  removeToken(token: string): void {
    this.tokens.delete(token);
  }
}
