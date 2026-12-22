/**
 * Real-user audit (long content): a 40-letter name and ₹12,34,56,789 never push a row off the
 * screen — every place that shows them on their own is one line with an ellipsis (or shrinks).
 */
import type ReactTestRenderer from 'react-test-renderer';
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const LONG = 'Venkata Satyanarayana Murthy Gangadharam'; // 40 letters
const BIG = 12345678900; // ₹12,34,56,789 in paise
const BIG_TEXT = '12,34,56,789';

type Node = ReactTestRenderer.ReactTestInstance;
const flat = (n: Node) =>
  [n.props.children]
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join('');

/** Text nodes showing `needle` as (almost) all of their text, with no line limit up their Text chain. */
function unbounded(h: Harness, needle: string): string[] {
  const out: string[] = [];
  h.tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .forEach(n => {
      const s = flat(n).trim();
      // a label (the name / the amount alone, maybe with a sign or arrow), not a sentence
      if (!s.includes(needle) || s.length > needle.length + 6) {
        return;
      }
      let p: Node | null = n;
      while (p) {
        if (p.props.numberOfLines || p.props.adjustsFontSizeToFit) {
          return;
        }
        p = p.parent;
        if (p && (p.type as unknown) !== 'Text' && typeof p.type === 'string') {
          break;
        }
      }
      out.push(s);
    });
  return out;
}

async function seed(h: Harness) {
  const person = await h.settle(h.api.createPerson({ display_name: LONG } as never));
  const tx = await h.settle(
    h.api.createTransaction({
      amount_paise: BIG,
      direction: 'out',
      occurred_at: new Date().toISOString(),
      person_id: person.id,
      person_name: LONG,
      note: LONG,
    }),
  );
  return { person, tx };
}

test('a 40-letter name and ₹12,34,56,789 stay on one line everywhere', async () => {
  const h = await renderApp({ seenGuides: ['home', 'people'] });
  const { person, tx } = await seed(h);
  const problems: string[] = [];
  const check = (where: string) => {
    for (const needle of [LONG, BIG_TEXT]) {
      unbounded(h, needle).forEach(s => problems.push(`${where}: "${s}"`));
    }
  };
  await h.go('home', 'Home');
  check('Home');
  await h.go('home', 'Transactions');
  check('All payments');
  await h.go('home', 'TransactionDetail', { id: tx.id });
  check('Payment');
  await h.go('people', 'People');
  expect(h.text()).toContain(LONG);
  check('People');
  await h.go('people', 'PersonDetail', { id: person.id });
  check('Person');
  await h.go('people', 'Money');
  check('Dues');
  await h.go('reports', 'Reports');
  check('Reports');
  expect(h.text()).toContain(BIG_TEXT);
  expect(problems).toEqual([]);
  await h.unmount();
}, 60000);
