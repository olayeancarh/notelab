// A small tar reader, so the checks need no tar program (Git's tar cannot read Windows paths).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const text = (buffer, start, length) => buffer.toString('utf8', start, start + length).replace(/\0.*$/s, '');

/** Reads a .tgz: [{ name, data }] for every file, with the leading "package/" removed. */
export function readTarball(file) {
  const tar = gunzipSync(readFileSync(file));
  const entries = [];
  let longName = null;
  for (let offset = 0; offset + 512 <= tar.length;) {
    const name = text(tar, offset, 100);
    if (name === '') break;
    const size = parseInt(text(tar, offset + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(tar[offset + 156]);
    const prefix = text(tar, offset + 345, 155);
    const data = tar.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      const path = /\d+ path=(.*)\n/.exec(data.toString('utf8'));
      if (path) longName = path[1];
    } else if (type === '0' || type === '\0') {
      const full = longName ?? (prefix ? `${prefix}/${name}` : name);
      longName = null;
      entries.push({ name: full.replace(/^package\//, ''), data });
    }
  }
  return entries;
}

export function extract(entries, folder) {
  for (const { name, data } of entries) {
    const target = join(folder, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, data);
  }
}
