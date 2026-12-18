import { fill } from './common/messages-helpers.js';
import { MESSAGES } from './common/messages.js';

/** The one line printed when the server cannot start: S-01 for a port in use, S-02 for anything else. */
export function startFailureLine(error: unknown, port: number): string {
  if ((error as NodeJS.ErrnoException)?.code === 'EADDRINUSE') return fill(MESSAGES['S-01'], { port });
  const reason = error instanceof Error ? error.message : String(error);
  return fill(MESSAGES['S-02'], { reason });
}
