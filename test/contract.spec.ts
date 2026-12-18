import { readFileSync } from 'node:fs';
import { MESSAGES } from '../src/common/messages.js';
import { TEXTS } from '../ui/src/texts.js';

const contract = readFileSync('docs/CONTRACT.md', 'utf8').replace(/\r/g, '');

/** Every table row of an appendix whose first cell is an ID: { id: text }. */
function appendix(heading: string): Record<string, string> {
  const start = contract.indexOf(heading);
  expect(start).toBeGreaterThan(-1);
  const end = contract.indexOf('\n## ', start + 5);
  const rows: Record<string, string> = {};
  for (const line of contract.slice(start, end === -1 ? undefined : end).split('\n')) {
    const row = line.match(/^\| ([A-Z][\w-]*) \| `(.*?)`( .*)? \|$/);
    if (row && row[1] !== 'ID') {
      expect(rows).not.toHaveProperty(row[1]);
      rows[row[1]] = row[2];
    }
  }
  return rows;
}

describe('the contract and the code say the same (Appendix A and B)', () => {
  it('Appendix A: messages.ts has the same IDs and texts as the contract, in both directions', () => {
    const fromContract = appendix('## Appendix A');
    expect(Object.keys(fromContract).length).toBeGreaterThan(40);
    expect({ ...MESSAGES }).toEqual(fromContract);
  });

  it('Appendix B: texts.ts has the same IDs and texts as the contract, in both directions', () => {
    const fromContract = appendix('## Appendix B');
    expect(Object.keys(fromContract).length).toBeGreaterThan(80);
    expect({ ...TEXTS }).toEqual(fromContract);
  });
});
