declare const require: (m: string) => any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');
import { parseNamePurpose, splitNamePurpose } from '../src/quickpay/cardLogic';

const CORPUS: {
  input: string;
  name: string | null;
  purpose: string | null;
  error: 'empty' | 'long' | null;
}[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'name_split_corpus.json'), 'utf8'),
);

describe('name + purpose from one sentence (shared corpus)', () => {
  it.each(CORPUS.map(c => [c.input || '(blank)', c] as const))('%s', (_n, c) => {
    expect(parseNamePurpose(c.input)).toEqual({
      name: c.name ?? '',
      purpose: c.purpose,
      error: c.error,
    });
  });

  it('splitNamePurpose keeps its old shape', () => {
    expect(splitNamePurpose('Munawar for food')).toEqual({ name: 'Munawar', purpose: 'food' });
  });

  it('the three copies of the corpus are byte-identical', () => {
    const root = path.join(__dirname, '..', '..');
    const files = [
      path.join(root, 'Backend', 'tests', 'data', 'name_split_corpus.json'),
      path.join(__dirname, 'data', 'name_split_corpus.json'),
      path.join(
        root, 'moneybin', 'android', 'app', 'src', 'test', 'resources', 'name_split_corpus.json',
      ),
    ].map((f: string) => fs.readFileSync(f));
    expect(files[1].equals(files[0])).toBe(true);
    expect(files[2].equals(files[0])).toBe(true);
  });
});
