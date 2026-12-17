import { readFileSync } from 'node:fs';

// package.json sits one folder above both src/ and dist/, and is always inside the npm package.
const file = new URL('../package.json', import.meta.url);

export const VERSION: string = (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
