/**
 * Maya screen (replaced Ask): plain consent card that never blocks simple commands, the guide opens
 * by itself once, confirmation cards, review walkthrough, "Ask Maya about this payment", and the
 * AI settings in plain words.
 */
import { renderApp, type Harness } from '../testUtils/appHarness';
import type { Api } from '../src/api/Api';
import type { MockDb } from '../src/api/mock/db';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const db = (h: Harness) => (h.api as Api & { db: MockDb }).db;

async function say(h: Harness, text: string) {
  await h.type('ai-input', text);
  await h.press('ai-send');
}

test('Maya: the old Ask route opens Maya; the AI consent is one sheet, only when a turn needs it', async () => {
  const h = await renderApp({ seenGuides: ['home'] });
  await h.go('home', 'Ask');
  // first open: Maya, one line, four chips. No paragraphs, no consent gate, no subtitle
  expect(h.text()).toContain('Ask me anything about your money');
  expect(h.text()).not.toContain('Let Maya answer questions');
  expect(h.text()).not.toContain('Things we noticed');
  expect(h.text()).not.toContain('Talk or type');
  expect(h.has('ai-allow')).toBe(false);
  expect(h.has('maya-mic')).toBe(true);
  await say(h, 'How much does Sagar K owe me?'); // reaches the model: the sheet asks, once
  expect(h.has('ai-allow')).toBe(true);
  expect(h.text()).toContain('Allow Maya’s AI for this?');
  await h.press('ai-allow');
  expect(h.has('ai-allow')).toBe(false);
  expect(h.text()).toContain('Sagar K owes you ₹2,000'); // the same question ran again by itself
  expect(h.text()).toContain('Sagar K · ₹2,000');
  expect(h.has('ask-new')).toBe(true);
  await h.unmount();
}, 30000);

test('Maya: simple commands work without the AI; a question asks for consent', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  await say(h, 'how much did I spend today?');
  expect(h.text()).toMatch(/You spent ₹[\d,.]+ today\./);
  await say(h, 'Which payments need review?');
  expect(h.text()).toMatch(/\d+ payments need review\./);
  await say(h, 'privacy mode on');
  expect(h.text()).toContain('Privacy mode is on. Amounts are hidden.');
  expect(h.has('ai-allow')).toBe(false); // nothing so far needed the AI
  await say(h, 'what did I pay Ravi for last month?');
  expect(h.has('ai-allow')).toBe(true);
  await h.unmount();
}, 30000);

test('Maya: a cash payment needs a Yes; No saves nothing; Change edits the amount', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  const before = db(h).transactions.length;
  await say(h, 'I paid 200 cash for vegetables');
  expect(h.text()).toContain('Should I record ₹200 as money paid?');
  expect(h.text()).toContain('For: vegetables');
  expect(db(h).transactions.length).toBe(before); // nothing saved yet
  await h.press('maya-yes');
  expect(h.text()).toContain('✓ Saved');
  expect(db(h).transactions.length).toBe(before + 1);
  expect(
    db(h).transactions.some(
      t => t.note === 'vegetables' && t.amount_paise === 20000,
    ),
  ).toBe(true);

  // a command with a person goes through the backend (it knows the user's people), which needs Maya allowed
  await say(h, 'Mohan naku 500 pampinchadu');
  await h.press('ai-allow');
  expect(h.text()).toContain('Should I record ₹500 as received from Mohan?');
  expect(h.text()).toContain('Mohan is new — they will be added to People.');
  await h.press('maya-no');
  expect(h.text()).toContain('Not saved');
  expect(db(h).transactions.length).toBe(before + 1);

  await say(h, 'maine Ravi ko 300 diye');
  await h.press('maya-change');
  await h.type('maya-edit-amount', '350');
  await h.press('maya-save-changed');
  expect(
    db(h).transactions.some(
      t => t.amount_paise === 35000 && t.direction === 'out',
    ),
  ).toBe(true);
  await h.unmount();
}, 30000);

test('Maya: review pending payments one at a time; answers land on the right payment', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  const pending = db(h)
    .transactions.filter(t => t.needs_review && !t.merged_into_id)
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  expect(pending.length).toBeGreaterThan(2);
  const [first, second, third] = pending;
  await say(h, 'review pending payments');
  expect(h.text()).toContain(`Payment 1 of ${pending.length}`);
  expect(h.text()).toContain('What was it for?');
  await say(h, 'groceries');
  expect(h.text()).toContain('Saved: groceries.');
  await h.press('maya-review-skip');
  expect(h.text()).toContain('Skipped.');
  await say(h, 'it was for school fees');
  const byId = (id: string) => db(h).transactions.find(t => t.id === id)!;
  expect(byId(first.id)).toMatchObject({
    note: 'groceries',
    needs_review: false,
  });
  expect(byId(second.id).note).toBe(second.note); // skipped: untouched
  expect(byId(second.id).needs_review).toBe(true);
  expect(byId(third.id)).toMatchObject({
    note: 'school fees',
    needs_review: false,
  });
  await h.press('maya-review-stop');
  expect(h.text()).toContain('Okay, stopped. The rest are still in Review.');
  await h.unmount();
}, 30000);

test('Ask Maya about this payment (voice notes stay where they were)', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  const tx = db(h).transactions.find(
    t => !t.merged_into_id && t.amount_paise > 0,
  )!;
  await h.go('transactions', 'TransactionDetail', { id: tx.id });
  await h.press('detail-more');
  expect(h.has('detail-ask-maya')).toBe(true);
  expect(h.text()).toContain('Ask Maya');
  await h.press('detail-ask-maya');
  expect(h.text()).toContain('I am looking at the ₹');
  await h.unmount();
}, 30000);

test('AI settings: on / off in plain words, a big "Talk to Maya" button, delete asks first', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  await say(h, 'How much does Sagar K owe me?');
  await h.press('ai-allow');
  await h.go('settings', 'AiSettings');
  expect(h.text()).toContain('Maya (AI answers)');
  expect(h.text()).toContain('Questions are on');
  expect(h.text()).toContain('Let me ask questions');
  expect(h.has('ai-open')).toBe(true);
  expect(h.text()).toContain('2 messages saved');
  await h.pressText('Delete saved questions');
  expect(h.text()).toContain('Delete saved questions?');
  expect(h.text()).toContain('Your payments are not touched.');
  await h.pressText('Yes, delete them');
  expect(h.text()).toContain('Nothing saved');
  await h.unmount();
}, 30000);

test('Maya looks like a chat: four chips, a quiet status, a pill composer', async () => {
  const h = await renderApp({ seenGuides: ['maya'] });
  await h.go('home', 'Maya');
  for (const c of ['Spent today?', 'Who will give me money?', 'Add ₹200 food', 'Open reports']) {
    expect(h.text()).toContain(c);
  }
  expect(h.has('maya-mic')).toBe(true); // round mic while the box is empty
  await h.type('ai-input', 'hi');
  expect(h.has('ai-send')).toBe(true); // Send replaces the mic once you type
  await h.unmount();
}, 30000);
