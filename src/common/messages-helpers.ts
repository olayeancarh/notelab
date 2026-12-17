import { MESSAGES } from './messages.js';

export type MessageId = keyof typeof MESSAGES;

/** Replaces `<name>` markers in a message, for example S-01 and its `<port>`. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/<(\w+)>/g, (marker, key: string) => String(values[key] ?? marker));
}
