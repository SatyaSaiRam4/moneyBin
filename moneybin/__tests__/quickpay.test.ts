/** "What was it for?" from the notification: note sender, card helpers, event upload field, strings. */
import { ApiError } from '../src/api/client';
import { translate } from '../src/i18n';
import { quickpay } from '../src/i18n/parts/quickpay';
import { keepOnPhone, proposalLabel, splitNamePurpose } from '../src/quickpay/cardLogic';
import { noteLabel, sendPendingNames, sendPendingNotes } from '../src/quickpay/noteSender';
import { quickPayWords } from '../src/quickpay/words';
import { toEventIn } from '../src/services/captureSync';
import type { CapturedEvent } from '../src/native/notificationCapture';

const result = (over = {}) => ({
  transaction_id: 't1',
  purpose: 'food',
  quick_pick: true,
  category_id: null,
  category_name: null,
  ...over,
});

function fakeNative(notes: { key: string; text: string }[]) {
  const calls: unknown[][] = [];
  return {
    calls,
    pendingNotes: async () => notes,
    noteResult: async (...a: unknown[]) => {
      calls.push(['noteResult', ...a]);
    },
    answered: async (k: string) => {
      calls.push(['answered', k]);
    },
  };
}

describe('sendPendingNotes', () => {
  test('sent: server has it, notification says Noted with the label', async () => {
    const n = fakeNative([{ key: 'k1', text: 'lunch' }]);
    const api = { postPaymentNote: jest.fn(async () => result()) };
    const r = await sendPendingNotes(api, n, 'en');
    expect(r).toEqual({ sent: 1, kept: 0, dropped: 0 });
    expect(api.postPaymentNote).toHaveBeenCalledWith({ event_key: 'k1', text: 'lunch', lang: 'en' });
    expect(n.calls).toEqual([['noteResult', 'k1', 'sent', 'Food']]);
  });

  test('category name wins; unknown words stay as typed; Telugu label', () => {
    expect(noteLabel(result({ category_name: 'Groceries' }), 'en')).toBe('Groceries');
    expect(noteLabel(result({ purpose: "Ravi's fees", quick_pick: false }), 'en')).toBe("Ravi's fees");
    expect(noteLabel(result(), 'te')).toBe(translate('te', 'purpose.food'));
  });

  test('offline or not uploaded yet: kept on the phone, "Saved on this phone"', async () => {
    for (const err of [new ApiError('network', 'x'), new ApiError('not_found', 'x', 404), new ApiError('server', 'x', 500)]) {
      const n = fakeNative([{ key: 'k1', text: 'tea' }]);
      const r = await sendPendingNotes({ postPaymentNote: async () => { throw err; } }, n, 'en');
      expect(r).toEqual({ sent: 0, kept: 1, dropped: 0 });
      expect(n.calls).toEqual([['noteResult', 'k1', 'saved']]);
    }
  });

  test('a refused note is dropped so it never retries forever', async () => {
    const n = fakeNative([{ key: 'k1', text: 'tea' }]);
    const r = await sendPendingNotes({ postPaymentNote: async () => { throw new ApiError('validation_error', 'bad', 422); } }, n, 'en');
    expect(r.dropped).toBe(1);
    expect(n.calls).toEqual([['answered', 'k1']]);
  });

  test('quiet mode (app running) changes nothing on failure and just removes finished questions', async () => {
    const n = fakeNative([{ key: 'a', text: 'x' }, { key: 'b', text: 'y' }]);
    let i = 0;
    const api = { postPaymentNote: async () => { if (i++ === 0) { return result(); } throw new ApiError('network', 'x'); } };
    await sendPendingNotes(api, n, 'en', true);
    expect(n.calls).toEqual([['answered', 'a']]);
  });

  test('several notes are sent one by one', async () => {
    const n = fakeNative([{ key: 'a', text: 'x' }, { key: 'b', text: 'y' }]);
    const api = { postPaymentNote: jest.fn(async () => result()) };
    expect((await sendPendingNotes(api, n, 'hi')).sent).toBe(2);
  });
});

describe('Maya card helpers', () => {
  test('proposal label', () => {
    expect(proposalLabel({ category_name: 'Food', purpose: 'food' }, 'en', 'dinner')).toBe('Food');
    expect(proposalLabel({ purpose: 'rent', quick_pick: true }, 'en', 'x')).toBe('Rent');
    expect(proposalLabel({ purpose: 'school fees' }, 'en', 'x')).toBe('school fees');
    expect(proposalLabel(undefined, 'en', 'typed')).toBe('typed');
  });
  test('keep on phone for offline and not-yet-uploaded only', () => {
    expect(keepOnPhone(new ApiError('network', 'x'))).toBe(true);
    expect(keepOnPhone(new ApiError('not_found', 'x', 404))).toBe(true);
    expect(keepOnPhone(new ApiError('validation_error', 'x', 422))).toBe(false);
    expect(keepOnPhone(new Error('x'))).toBe(false);
  });
});

describe('event upload carries the note', () => {
  const ev = (over: Partial<CapturedEvent>): CapturedEvent => ({
    event_key: 'k', source: 'sms', app_source: 'bank', package_name: 'p', amount_paise: 100, direction: 'out',
    counterparty_raw: null, reference: null, occurred_at: '2026-12-14T10:00:00Z', status: 'success', parser_version: '2.0.0', ...over,
  });
  test('purpose is sent only when present', () => {
    expect(toEventIn(ev({ purpose: 'tea' })).purpose).toBe('tea');
    expect('purpose' in toEventIn(ev({}))).toBe(false);
  });
});

describe('strings', () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  test.each([['te', quickpay.te], ['hi', quickpay.hi]])('%s matches English', (_l, table) => {
    for (const k of Object.keys(quickpay.en) as (keyof typeof quickpay.en)[]) {
      expect(table[k]?.trim().length).toBeGreaterThan(0);
      expect([k, holes(table[k])]).toEqual([k, holes(quickpay.en[k])]);
    }
  });
  test('native words keep {label} and {n} for the phone to fill', () => {
    const w = quickPayWords((k, v) => translate('en', k, v));
    expect(w.noted).toBe('Noted: {label} ✓');
    expect(w.summary).toBe('{n} payments need a name');
    expect(w.add_name).toBe('Name');
    expect(w.contact).toBe('Contact');
    expect(w.maya).toBe('Maya');
    expect(w.ask_in).toBe('who sent it?');
    expect(w.ask_out).toBe('who was it?');
  });
  test('the Settings switch is the new wording', () => {
    expect(translate('en', 'notifSettings.paymentPrompt')).toBe('Ask who it was when a name is missing');
  });
});

describe('"who was it?" (name) flow', () => {
  test('Maya card text: name first, "for ..." is the purpose', () => {
    expect(splitNamePurpose('Munawar')).toEqual({ name: 'Munawar', purpose: null });
    expect(splitNamePurpose('munawar for food')).toEqual({ name: 'Munawar', purpose: 'food' });
    expect(splitNamePurpose("it was Ravi Kumar about rent.")).toEqual({ name: 'Ravi Kumar', purpose: 'rent' });
    expect(splitNamePurpose('from Sagar')).toEqual({ name: 'Sagar', purpose: null });
    expect(splitNamePurpose('రవి కోసం భోజనం').name).toBe('రవి');
    expect(splitNamePurpose('रवि के लिए खाना')).toEqual({ name: 'रवि', purpose: 'खाना' });
  });

  test('the card label shows the person (and the purpose when said)', () => {
    expect(proposalLabel({ person_name: 'Munawar' }, 'en', 'x')).toBe('Munawar');
    expect(proposalLabel({ person_name: 'Munawar', purpose: 'food', quick_pick: true }, 'en', 'x')).toBe('Munawar · Food');
  });

  function nameNative(names: { key: string; name: string; phone: string | null }[]) {
    const calls: unknown[][] = [];
    return {
      calls,
      pendingNames: async () => names,
      nameResult: async (...a: unknown[]) => {
        calls.push(['nameResult', ...a]);
      },
      answered: async (k: string) => {
        calls.push(['answered', k]);
      },
    };
  }
  const named = (over = {}) => ({ person_id: 'p1', person_name: 'Munawar', kept: false, ...over });

  test('sent: the server linked the person, the notification shows one confirming line', async () => {
    const n = nameNative([{ key: 'k1', name: 'munawar', phone: '9876543210' }]);
    const api = { postPaymentName: jest.fn(async () => named()) };
    expect(await sendPendingNames(api, n)).toEqual({ sent: 1, kept: 0, dropped: 0 });
    expect(api.postPaymentName).toHaveBeenCalledWith({ event_key: 'k1', name: 'munawar', phone: '9876543210' });
    expect(n.calls).toEqual([['nameResult', 'k1', 'sent', 'Munawar']]);
  });

  test('offline, signed out, or not uploaded yet: the name stays on the phone', async () => {
    for (const err of [new ApiError('network', 'x'), new ApiError('unauthorized', 'missing bearer token', 401), new ApiError('not_found', 'x', 404)]) {
      const n = nameNative([{ key: 'k1', name: 'Ravi', phone: null }]);
      const r = await sendPendingNames({ postPaymentName: async () => { throw err; } }, n);
      expect(r).toEqual({ sent: 0, kept: 1, dropped: 0 });
      expect(n.calls).toEqual([]);
    }
  });

  test('a name the server refuses is dropped', async () => {
    const n = nameNative([{ key: 'k1', name: 'x', phone: null }]);
    const r = await sendPendingNames({ postPaymentName: async () => { throw new ApiError('validation_error', 'x', 422); } }, n);
    expect(r).toEqual({ sent: 0, kept: 0, dropped: 1 });
    expect(n.calls).toEqual([['answered', 'k1']]);
  });
});
