/**
 * Maya (pure parts): local intent router (en / te / hi / mixed), amounts and speech, the pending-review
 * sequence (answers land on the right payment), wake-trigger params, the TTS wrapper fallback,
 * string parity for the Maya part, and the demo confirm flow with idempotency.
 */
import { NativeModules, Platform } from 'react-native';
import { createMockApi } from '../src/api/mock/mockApi';
import { mayaEn, mayaHi, mayaTe } from '../src/i18n/parts/maya';
import { translate } from '../src/i18n';
import {
  numberToWordsEn,
  parseAmountPaise,
  speakRupees,
  toSpeakable,
} from '../src/maya/numbers';
import {
  answerReview,
  cleanPurpose,
  currentItem,
  isFinished,
  startReview,
  type ReviewItem,
} from '../src/maya/reviewSession';
import { routeIntent } from '../src/maya/router';
import { registerShoppingVoice } from '../src/maya/shoppingBridge';
import { StageTimer, formatTimings } from '../src/maya/timings';
import { initialUtterance, mayaParams, stripWakeWord } from '../src/maya/trigger';
import { textToSpeech } from '../src/native/textToSpeech';

// ---------------- router ----------------
describe('local intent router', () => {
  test.each([
    // spend
    ['How much did I spend today?', { type: 'spend', period: 'today' }],
    ['how much did i spend yesterday', { type: 'spend', period: 'yesterday' }],
    ['ee month nenu entha spend chesanu', { type: 'spend', period: 'month' }],
    ['ఈరోజు నేను ఎంత ఖర్చు పెట్టాను?', { type: 'spend', period: 'today' }],
    ['ninna entha kharchu chesanu', { type: 'spend', period: 'yesterday' }],
    ['aaj kitna kharcha hua', { type: 'spend', period: 'today' }],
    ['इस महीने मैंने कितना खर्च किया?', { type: 'spend', period: 'month' }],
    ['kal kitna kharch kiya', { type: 'spend', period: 'yesterday' }],
    // navigation
    ['Open People', { type: 'navigate', screen: 'People' }],
    ['show my budgets', { type: 'navigate', screen: 'Budgets' }],
    ['settings kholo', { type: 'navigate', screen: 'Settings' }],
    ['మనుషులు చూపించు', { type: 'navigate', screen: 'People' }],
    ['लेनदेन दिखाओ', { type: 'navigate', screen: 'Transactions' }],
    ['open smart cart', { type: 'navigate', screen: 'SmartCart' }],
    // language
    ['change language to Telugu', { type: 'language', lang: 'te' }],
    ['telugu lo matladu', { type: 'language', lang: 'te' }],
    ['hindi mein bolo', { type: 'language', lang: 'hi' }],
    ['भाषा अंग्रेजी करो', { type: 'language', lang: 'en' }],
    // privacy
    ['privacy mode on', { type: 'privacy', on: true }],
    ['turn off privacy mode', { type: 'privacy', on: false }],
    ['ప్రైవసీ ఆన్ చేయి', { type: 'privacy', on: true }],
    ['प्राइवेसी बंद करो', { type: 'privacy', on: false }],
    // review
    ['Which payments need review?', { type: 'needsReview' }],
    ['review pending payments', { type: 'reviewWalkthrough' }],
    ['ఒక్కొక్కటి చూపించు రివ్యూ', { type: 'reviewWalkthrough' }],
    // stop
    ['stop', { type: 'stop' }],
    ['ఆపు', { type: 'stop' }],
    ['bas', { type: 'stop' }],
  ])('%s', (text, expected) => {
    expect(routeIntent(text)).toEqual(expected);
  });

  test.each([
    // Telugu-English: "Sagar sent me 500"
    ['Sagar naku 500 pampinchadu', 'in', 50000, 'Sagar', undefined],
    ['సాగర్ నాకు 500 పంపించాడు', 'in', 50000, 'సాగర్', undefined],
    ['Ravi naku 2k ichadu', 'in', 200000, 'Ravi', undefined],
    // Hindi-English
    ['Sagar ne mujhe 500 bheje', 'in', 50000, 'Sagar', undefined],
    ['राम ने मुझे ₹1,500 दिए', 'in', 150000, 'राम', undefined],
    ['maine Ravi ko 300 diye', 'out', 30000, 'Ravi', undefined],
    // English
    ['I received 750 from Lakshmi', 'in', 75000, 'Lakshmi', undefined],
    ['I paid 200 cash for vegetables', 'out', 20000, undefined, 'vegetables'],
    ['gave 1200 to Suresh for rent', 'out', 120000, 'Suresh', 'rent'],
    ['spent five hundred rupees on medicines', 'out', 50000, undefined, 'medicines'],
    ['nenu Ravi ki 300 ichanu', 'out', 30000, 'Ravi', undefined],
    ['kooragayala kosam 200 nagadu ichanu', 'out', 20000, undefined, 'kooragayala'],
    ['sabzi ke liye 200 nakad diye', 'out', 20000, undefined, 'sabzi'],
  ])('money: %s', (text, direction, paise, person, purpose) => {
    const r = routeIntent(text);
    expect(r).toMatchObject({ type: 'addCash', direction, amountPaise: paise });
    if (r?.type === 'addCash') {
      expect(r.person).toBe(person);
      expect(r.purpose).toBe(purpose);
    }
  });

  test.each([
    'How much did I pay Sagar in November?',
    'who owes me money',
    'what did I spend on food this month',
    'is mahine khane pe kitna kharcha hua',
    'compare this month with last month',
    'split 900 between 3 people',
    'how much do I owe Ravi',
    '',
  ])('goes to the AI (not a simple command): %s', text => {
    expect(routeIntent(text)).toBeNull();
  });

  test('shopping: fallback parser, then the registered Smart Cart parser', () => {
    expect(routeIntent('add 2 milk to cart')).toEqual({
      type: 'shopping',
      command: { op: 'add', item: 'milk', quantity: 2, text: 'add 2 milk to cart' },
    });
    expect(routeIntent('cart total')).toMatchObject({ type: 'shopping', command: { op: 'total' } });
    registerShoppingVoice({
      parse: t => (t.includes('paalu') ? { op: 'add', item: 'paalu', text: t } : null),
      run: async () => ({ reply: 'ok' }),
    });
    expect(routeIntent('cart lo paalu veyyi')).toMatchObject({
      type: 'shopping',
      command: { op: 'add', item: 'paalu' },
    });
    registerShoppingVoice(null);
  });
});

// ---------------- numbers & speech ----------------
describe('amounts and speaking', () => {
  test.each([
    ['500', 50000],
    ['₹2,500', 250000],
    ['Rs. 99.50', 9950],
    ['2k', 200000],
    ['1.5 lakh', 15000000],
    ['५००', 50000],
    ['౫౦౦', 50000],
    ['five hundred', 50000],
    ['two thousand five hundred', 250000],
    ['paanch sau', 50000],
    ['aidu vandalu', 50000],
    ['ఐదు వందలు', 50000],
    ['पांच सौ', 50000],
    ['ek hazaar', 100000],
    ['no number here', null],
  ])('%s', (text, paise) => {
    expect(parseAmountPaise(text)).toBe(paise);
  });

  test('rupees are spoken naturally', () => {
    expect(numberToWordsEn(123456)).toBe('one lakh twenty three thousand four hundred fifty six');
    expect(speakRupees(50000, 'en')).toBe('five hundred rupees');
    expect(speakRupees(100, 'en')).toBe('one rupee');
    expect(speakRupees(150050, 'en')).toBe('one thousand five hundred rupees and fifty paise');
    expect(speakRupees(50000, 'te')).toBe('500 రూపాయలు');
    expect(speakRupees(50000, 'hi')).toBe('500 रुपये');
    expect(toSpeakable('You spent ₹1,500 today. 🎉', 'en')).toBe(
      'You spent one thousand five hundred rupees today.',
    );
    expect(toSpeakable('Sagar K owes you ₹2,000.', 'en')).toBe(
      'Sagar K owes you two thousand rupees.',
    );
  });
});

// ---------------- pending review sequence ----------------
const ITEMS: ReviewItem[] = [
  { id: 'tx-c', amount_paise: 30000, direction: 'out', who: 'C', date: '2026-12-03' },
  { id: 'tx-a', amount_paise: 10000, direction: 'out', who: 'A', date: '2026-12-01' },
  { id: 'tx-b', amount_paise: 20000, direction: 'in', who: 'B', date: '2026-12-02' },
];

describe('review pending payments, one at a time', () => {
  test('asks oldest first and maps each answer to the payment it was asked about', () => {
    let s = startReview(ITEMS);
    expect(currentItem(s)?.id).toBe('tx-a');
    let r = answerReview(s, 'tx-a', 'it was for groceries');
    expect(r.action).toEqual({ type: 'purpose', txId: 'tx-a', purpose: 'groceries' });
    s = r.state;
    expect(currentItem(s)?.id).toBe('tx-b');
    r = answerReview(s, 'tx-b', 'skip');
    expect(r.action).toEqual({ type: 'skip', txId: 'tx-b' });
    s = r.state;
    r = answerReview(s, 'tx-c', 'sabzi ke liye');
    expect(r.action).toEqual({ type: 'purpose', txId: 'tx-c', purpose: 'sabzi' });
    expect(isFinished(r.state)).toBe(true);
  });

  test('a late answer for an earlier question never lands on the current payment', () => {
    let s = startReview(ITEMS);
    s = answerReview(s, 'tx-a', 'skip').state; // user tapped Skip...
    // ...and the recognizer then delivers the answer that was meant for tx-a
    const late = answerReview(s, 'tx-a', 'rent');
    expect(late.action).toEqual({ type: 'ignored', reason: 'already-handled' });
    expect(currentItem(late.state)?.id).toBe('tx-b'); // tx-b is untouched and still asked
    // an answer for a payment that isn't in this review is ignored too
    expect(answerReview(s, 'tx-zzz', 'rent').action).toEqual({ type: 'ignored', reason: 'unknown-id' });
  });

  test('answering a later payment out of order does not skip the current one', () => {
    let s = startReview(ITEMS);
    const r = answerReview(s, 'tx-c', 'medicine');
    expect(r.action).toEqual({ type: 'purpose', txId: 'tx-c', purpose: 'medicine' });
    s = r.state;
    expect(currentItem(s)?.id).toBe('tx-a');
    s = answerReview(s, 'tx-a', 'milk').state;
    expect(currentItem(s)?.id).toBe('tx-b');
    s = answerReview(s, 'tx-b', 'salary').state;
    expect(isFinished(s)).toBe(true); // tx-c was already handled, so we're done
  });

  test('stop ends the walk; telugu / hindi skip words work', () => {
    let s = startReview(ITEMS);
    expect(answerReview(s, 'tx-a', 'తర్వాత').action).toEqual({ type: 'skip', txId: 'tx-a' });
    expect(answerReview(s, 'tx-a', 'छोड़ो').action).toEqual({ type: 'skip', txId: 'tx-a' });
    const r = answerReview(s, 'tx-a', 'stop');
    expect(r.action).toEqual({ type: 'stop' });
    expect(isFinished(r.state)).toBe(true);
    expect(answerReview(r.state, 'tx-b', 'rent').action).toEqual({ type: 'ignored', reason: 'finished' });
    expect(cleanPurpose('It was for school fees.')).toBe('school fees');
    expect(cleanPurpose('kirana kosam')).toBe('kirana');
    s = startReview([]);
    expect(isFinished(s)).toBe(true);
  });
});

// ---------------- triggers, timings ----------------
test('wake trigger: with an utterance it runs directly, without one it listens', () => {
  expect(stripWakeWord('Maya, how much did I spend today?')).toBe('how much did I spend today?');
  expect(mayaParams('Hey Maya how much did I spend today')).toEqual({
    utterance: 'how much did I spend today',
    source: 'wake',
  });
  expect(mayaParams('Maya')).toEqual({ listen: true, source: 'wake' });
  expect(initialUtterance({ question: 'Who owes me?' })).toBe('Who owes me?');
  expect(initialUtterance(undefined)).toBeUndefined();
});

test('stage timer', () => {
  let now = 0;
  const tm = new StageTimer(() => now);
  tm.start('stt_ms');
  now = 1200;
  tm.end('stt_ms');
  tm.set('llm_ms', 830.4);
  expect(formatTimings(tm.values)).toBe('stt_ms=1200 llm_ms=830');
});

// ---------------- TTS wrapper fallback ----------------
describe('text-to-speech wrapper', () => {
  const realOS = Platform.OS;
  afterEach(() => {
    Platform.OS = realOS;
    delete (NativeModules as Record<string, unknown>).TextToSpeechModule;
  });

  test('missing module: nothing breaks, the text is just shown', async () => {
    Platform.OS = 'android';
    expect(await textToSpeech.speak('₹500', 'en')).toEqual({ spoken: false, reason: 'unavailable' });
    expect(await textToSpeech.isAvailable()).toBe(false);
    expect(await textToSpeech.voices()).toEqual({ en: false, te: false, hi: false });
    await expect(textToSpeech.stop()).resolves.toBeUndefined();
  });

  test('speaks amounts as words in the right voice; a missing voice falls back', async () => {
    Platform.OS = 'android';
    const speak = jest.fn().mockResolvedValue({ completed: true });
    (NativeModules as Record<string, unknown>).TextToSpeechModule = {
      speak,
      stop: jest.fn().mockResolvedValue(null),
      isAvailable: jest.fn().mockResolvedValue(true),
      voices: jest.fn().mockResolvedValue({ 'en-IN': true, 'te-IN': false, 'hi-IN': true }),
    };
    expect(await textToSpeech.speak('You spent ₹500.', 'en')).toEqual({ spoken: true, completed: true });
    expect(speak).toHaveBeenCalledWith('You spent five hundred rupees.', {
      language: 'en-IN',
      rate: 0.95,
      pitch: 1.05,
      voice: undefined,
      allowNetwork: false,
      flush: true,
    });
    expect(await textToSpeech.voices()).toEqual({ en: true, te: false, hi: true });
    speak.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'LANG_UNAVAILABLE' }));
    expect(await textToSpeech.speak('₹500', 'te')).toEqual({ spoken: false, reason: 'no-voice' });
  });
});

// ---------------- strings ----------------
test('Maya strings exist in te and hi with the same placeholders', () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const k of Object.keys(mayaEn) as (keyof typeof mayaEn)[]) {
    expect(mayaTe[k]?.trim().length).toBeGreaterThan(0);
    expect(mayaHi[k]?.trim().length).toBeGreaterThan(0);
    expect([k, holes(mayaTe[k])]).toEqual([k, holes(mayaEn[k])]);
    expect([k, holes(mayaHi[k])]).toEqual([k, holes(mayaEn[k])]);
  }
  // parts are merged on top of the base tables (Ask is now Maya)
  expect(translate('en', 'ask.title')).toBe('Maya');
  expect(translate('te', 'maya.mic.on')).toContain('మైక్రోఫోన్');
});

// ---------------- demo confirm flow ----------------
test('demo Maya: proposals change nothing until confirmed; a repeated Yes is idempotent', async () => {
  const api = createMockApi({ latencyMs: 0 });
  const before = api.db.transactions.length;
  const a = await api.mayaPropose({
    kind: 'create_cash_transaction',
    args: { amount_rupees: 200, direction: 'out', purpose: 'vegetables' },
  });
  expect(a.status).toBe('proposed');
  expect(api.db.transactions.length).toBe(before);
  const done = await api.mayaConfirm(a.id, 'key-1');
  const again = await api.mayaConfirm(a.id, 'key-1');
  expect(again.result).toEqual(done.result);
  expect(api.db.transactions.length).toBe(before + 1);
  await expect(api.mayaConfirm(a.id, 'key-2')).rejects.toMatchObject({ status: 409 });
  const tx = api.db.transactions.find(x => x.id === done.result?.transaction_id)!;
  expect(tx).toMatchObject({ amount_paise: 20000, direction: 'out', note: 'vegetables' });

  const b = await api.mayaPropose({
    kind: 'create_cash_transaction',
    args: { amount_rupees: 1, direction: 'in' },
  });
  await api.mayaCancel(b.id);
  await expect(api.mayaConfirm(b.id, 'key-3')).rejects.toMatchObject({ status: 409 });
  expect(api.db.transactions.length).toBe(before + 1);
});
