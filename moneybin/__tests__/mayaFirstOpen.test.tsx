/**
 * Maya's FIRST open: she must be ready at once. Listening starts without waiting for the history,
 * the consent or the server; a refused microphone is one line + a button; the AI consent is one sheet
 * shown only when a turn needs the model; the app warms everything up as soon as it opens.
 */
import { renderApp } from '../testUtils/appHarness';
import { routeIntent } from '../src/maya/router';
import { resetWarm, warmMaya, warmServer } from '../src/maya/warm';
import { speechToText } from '../src/native/speechToText';
import { textToSpeech } from '../src/native/textToSpeech';
import type { Api } from '../src/api/Api';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

const never = () => new Promise<never>(() => undefined);

beforeEach(() => {
  jest.restoreAllMocks();
  resetWarm();
});

test('opening Maya with the mic starts listening at once, even if history and consent never answer', async () => {
  const listen = jest
    .spyOn(speechToText, 'listen')
    .mockImplementation(() => never());
  jest.spyOn(speechToText, 'prepare').mockResolvedValue(true);
  jest.spyOn(textToSpeech, 'init').mockResolvedValue(true);
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  const api = h.api as Api;
  jest.spyOn(api, 'getAiHistory').mockImplementation(() => never());
  jest.spyOn(api, 'listConsents').mockImplementation(() => never());
  jest.spyOn(api, 'mayaWarmup').mockImplementation(() => never());
  await h.go('home', 'Maya', { listen: true, source: 'appbar' });
  expect(listen).toHaveBeenCalledTimes(1);
  expect(h.text()).toContain('Listening');
  await h.unmount();
}, 30000);

test('after the user allows the microphone, listening continues by itself; a refusal is one line and a button', async () => {
  // the native side resolves the listen() only after the permission prompt was answered
  let grant!: (r: { text: string; alternatives: string[] }) => void;
  const listen = jest
    .spyOn(speechToText, 'listen')
    .mockImplementationOnce(() => new Promise(res => (grant = res)));
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya', { listen: true, source: 'appbar' });
  expect(listen).toHaveBeenCalledTimes(1);
  expect(h.text()).toContain('Listening'); // the prompt is up; the screen already says so
  await h.settle(Promise.resolve(grant({ text: 'how much did I spend today', alternatives: [] })));
  expect(h.text()).toMatch(/You spent ₹[\d,.]+ today\./);
  await h.unmount();

  jest.spyOn(speechToText, 'listen').mockRejectedValue({ code: 'PERMISSION_BLOCKED' });
  const h2 = await renderApp({ seenGuides: ['home', 'maya'] });
  await h2.go('home', 'Maya', { listen: true, source: 'appbar' });
  expect(h2.text()).toContain('Microphone is off for MoneyTrack.');
  expect(h2.has('maya-open-settings')).toBe(true);
  await h2.unmount();
}, 30000);

test('a phone with no offline speech pack gets one button, "Allow online listening"', async () => {
  jest.spyOn(speechToText, 'listen').mockRejectedValue({ code: 'LANG_UNAVAILABLE' });
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya', { listen: true, source: 'appbar' });
  expect(h.text()).toContain('I need internet to hear this language.');
  expect(h.has('maya-allow-online')).toBe(true);
  await h.unmount();
}, 30000);

test('the empty state is Maya, one line and four chips that work', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  expect(h.text()).toContain('Ask me anything about your money');
  for (const k of ['mq.chip.spent', 'mq.chip.owe', 'mq.chip.add', 'mq.chip.reports']) {
    expect(h.has(`maya-chip-${k}`)).toBe(true);
  }
  await h.press('maya-chip-mq.chip.spent');
  expect(h.text()).toMatch(/You spent ₹[\d,.]+ today\./);
  expect(h.text()).not.toContain('Ask me anything about your money');
  await h.unmount();
}, 30000);

test('the AI consent sheet appears only for a turn that needs the model, with one Allow button', async () => {
  const h = await renderApp({ seenGuides: ['home', 'maya'] });
  await h.go('home', 'Maya');
  await h.type('ai-input', 'how much did I spend today?');
  await h.press('ai-send');
  expect(h.has('ai-allow')).toBe(false);
  await h.type('ai-input', 'what did I pay Ravi for last month?');
  await h.press('ai-send');
  expect(h.has('ai-allow')).toBe(true);
  await h.unmount();
}, 30000);

test('warm-up: the app warms the server, the recogniser and the voice as soon as it opens', async () => {
  const prepare = jest.spyOn(speechToText, 'prepare').mockResolvedValue(true);
  const init = jest.spyOn(textToSpeech, 'init').mockResolvedValue(true);
  const h = await renderApp({ seenGuides: ['home'] }); // Home only: Maya was never opened
  expect(prepare).toHaveBeenCalled();
  expect(init).toHaveBeenCalled();
  await h.unmount();
});

test('warmServer pings once per few minutes and tries again after a failure', async () => {
  const ping = jest.fn().mockResolvedValue({});
  const api = { mode: 'real', mayaWarmup: ping } as unknown as Api;
  await warmServer(api, 1000);
  await warmServer(api, 2000);
  expect(ping).toHaveBeenCalledTimes(1);
  await warmServer(api, 1000 + 5 * 60 * 1000);
  expect(ping).toHaveBeenCalledTimes(2);
  resetWarm();
  const bad = jest.fn().mockRejectedValue(new Error('down'));
  const api2 = { mode: 'real', mayaWarmup: bad } as unknown as Api;
  expect(await warmServer(api2, 1)).toBe(false);
  await warmServer(api2, 2);
  expect(bad).toHaveBeenCalledTimes(2);
  warmMaya(null, { voice: false });
});

test('"Add ₹200 food" is understood on the phone', () => {
  expect(routeIntent('Add ₹200 food')).toMatchObject({
    type: 'addCash',
    direction: 'out',
    amountPaise: 20000,
    purpose: 'food',
  });
});
