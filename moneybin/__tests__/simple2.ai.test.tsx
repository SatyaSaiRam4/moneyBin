/**
 * Pass 2 — Ask (AI): plain words, one big "turn on" button, the guide opens by itself the first
 * time the question screen shows, a send button with a word, and plain AI settings.
 */
import { renderApp, type Harness } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const sendOff = (h: Harness) =>
  h.tree.root
    .findAllByProps({ testID: 'ai-send' })
    .some(n => n.props.accessibilityState?.disabled === true);

test('Ask: plain "before you start" page, then the guide opens by itself once', async () => {
  const h = await renderApp({ seenGuides: ['home'] });
  await h.go('home', 'Ask');
  expect(h.text()).toContain(
    'Ask about your money in your own words. These are sample answers — nothing leaves your phone.',
  );
  expect(h.text()).toContain('What we send to Google’s AI');
  expect(h.text()).toContain('What we never send');
  // "Good to know" details are tucked away
  expect(h.text()).not.toContain('It only reads.');
  await h.press('ask-facts');
  expect(h.text()).toContain('It only reads.');
  expect(h.has('ai-not-now')).toBe(true);
  await h.press('ai-allow');
  // first time on the question screen: the 3-step guide opens by itself
  expect(h.text()).toContain('Or tap one of the ready questions.');
  await h.press('guide-got-it');
  expect(h.text()).toContain('Tap a question to ask it');
  expect(h.text()).toContain('Things we noticed');
  expect(h.text()).toContain('Ask');
  expect(sendOff(h)).toBe(true); // nothing typed yet
  await h.type('ai-input', 'How much did I spend on food this month?');
  expect(sendOff(h)).toBe(false);
  await h.press('ai-send');
  expect(h.text()).toContain('From your payments');
  expect(h.has('ask-new')).toBe(true);
  await h.unmount();
}, 30000);

test('AI settings: on / off in plain words, a big "Ask a question" button, delete asks first', async () => {
  const h = await renderApp({ seenGuides: ['home', 'ask'] });
  await h.go('home', 'Ask');
  await h.press('ai-allow');
  await h.pressText('Ask: How much does Sagar K owe me?');
  await h.go('settings', 'AiSettings');
  expect(h.text()).toContain('Turn questions on or off, and see what is sent.');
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
