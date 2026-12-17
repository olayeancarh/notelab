// One-off helper: writes src/common/messages.ts and ui/src/texts.ts from the tables in
// docs/CONTRACT.md (Appendix A and B), so no text is typed by hand. The snapshot test
// checks the two files against the contract again.
import { readFileSync, writeFileSync } from 'node:fs';

const spec = readFileSync('docs/CONTRACT.md', 'utf8').replace(/\r/g, '');

function table(heading, idPattern) {
  const start = spec.indexOf(heading);
  const section = spec.slice(start, spec.indexOf('\n## ', start + 5));
  const rows = [];
  for (const line of section.split('\n')) {
    const m = line.match(new RegExp(`^\\| (${idPattern}) \\| \`(.*?)\`( .*)? \\|$`));
    if (m) rows.push([m[1], m[2]]);
  }
  return rows;
}

function write(file, doc, name, rows) {
  const body = rows.map(([id, text]) => `  ${JSON.stringify(id)}: ${JSON.stringify(text)},`).join('\n');
  writeFileSync(file, `// ${doc}\nexport const ${name} = {\n${body}\n} as const;\n`);
  console.log(file, rows.length, 'entries');
}

write(
  'src/common/messages.ts',
  'API and system messages, keyed by the IDs of Appendix A of docs/CONTRACT.md. Do not edit by hand.',
  'MESSAGES',
  table('## Appendix A', 'A-\\d+|INVALID_JSON|S-\\d+'),
);
write(
  'ui/src/texts.ts',
  'UI texts, keyed by the IDs of Appendix B of docs/CONTRACT.md. Do not edit by hand.',
  'TEXTS',
  table('## Appendix B', 'U-\\d+'),
);
