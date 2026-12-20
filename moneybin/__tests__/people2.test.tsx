/** Phase 2: strings parity, alert text + privacy, bell, Alerts screen, Needs your answer, Money lists. */
import { createMockApi } from '../src/api/mock/mockApi';
import { translate, type StringKey } from '../src/i18n';
import { peopleEn, peopleHi, peopleTe } from '../src/i18n/parts/people';
import type { AppNotification } from '../src/api/peopleTypes';
import { notificationText, notificationLink } from '../src/screens/people/notifText';
import { renderApp } from '../testUtils/appHarness';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

describe('people strings (parts/people.ts)', () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  test.each([
    ['te', peopleTe],
    ['hi', peopleHi],
  ])('%s covers every key with matching placeholders', (_l, table) => {
    for (const k of Object.keys(peopleEn) as (keyof typeof peopleEn)[]) {
      expect(table[k]?.trim().length).toBeGreaterThan(0);
      expect([k, holes(table[k])]).toEqual([k, holes(peopleEn[k])]);
    }
  });
  test('translate() sees the part keys in every language', () => {
    expect(translate('en', 'nc.title')).toBe('Alerts');
    expect(translate('te', 'nc.title')).not.toBe('Alerts');
    expect(translate('hi', 'na.step', { n: 1, total: 3 })).toContain('3');
  });
});

describe('alert text', () => {
  const base = (over: Partial<AppNotification>): AppNotification => ({
    id: 'n1',
    type: 'incoming_transaction',
    title_key: 'notif.incoming_transaction.title',
    body_key: 'notif.incoming_transaction.body',
    params: { amount_paise: 50000, person_name: 'Sagar' },
    entity_type: 'transaction',
    entity_id: 't1',
    action_state: 'none',
    created_at: '',
    read_at: null,
    resolved_at: null,
    maya_link: 'moneytrack://maya?context=n1',
    ...over,
  });
  const t = (k: StringKey, v?: Record<string, string | number>) => translate('en', k, v);
  test('amounts go through the money formatter (privacy mask)', () => {
    const shown = notificationText(base({}), t, p => `₹${p / 100}`);
    expect(shown.body).toBe('Sagar sent you ₹500.');
    const hidden = notificationText(base({}), t, () => '₹ ••••');
    expect(hidden.body).toContain('₹ ••••');
    expect(hidden.body).not.toContain('500');
  });
  test('repayment suggestion picks the direction text', () => {
    const n = base({
      type: 'possible_repayment',
      title_key: 'notif.possible_repayment.title',
      body_key: 'notif.possible_repayment.body',
      params: { amount_paise: 50000, match_amount_paise: 50000, owed_paise: 200000, person_name: 'Sagar', direction: 'in' },
    });
    expect(notificationText(n, t, p => `₹${p / 100}`).body).toBe(
      'Sagar sent you ₹500. Count it against the ₹2000 they will give you?',
    );
  });
  test('links', () => {
    expect(notificationLink(base({}))).toBe('moneytrack://transaction/t1');
    expect(notificationLink(base({ entity_type: 'question' }))).toBe('moneytrack://needs-answer');
  });
});

describe('demo flows', () => {
  test('Home has the bell with a count and opens Alerts; mark all as read clears it', async () => {
    const h = await renderApp({ seenGuides: ['home', 'alerts'] });
    expect(h.has('header-bell')).toBe(true);
    expect(h.has('header-settings')).toBe(true);
    expect(await h.settle(h.api.getUnreadCount())).toBeGreaterThan(0);
    await h.press('header-bell');
      expect(h.text()).toContain('Is this paid back?');
    await h.press('nc-mark-all');
    const n = await h.settle(h.api.getUnreadCount());
    expect(n).toBe(0);
    await h.unmount();
  }, 30000);

  test('a repayment suggestion can be confirmed from the alert', async () => {
    const h = await renderApp({ seenGuides: ['alerts'] });
    await h.go('home', 'Notifications');
    const before = await h.settle(h.api.listRepaymentSuggestions());
    expect(before.length).toBeGreaterThan(0);
    const note = (await h.settle(h.api.listNotifications())).items.find(
      x => x.type === 'possible_repayment',
    )!;
    await h.press(`nc-confirm-${note.id}`);
    const after = await h.settle(h.api.listRepaymentSuggestions());
    expect(after.length).toBe(before.length - 1);
    await h.unmount();
  }, 30000);

  test('Needs your answer: pick a person, answer goes to that payment', async () => {
    const h = await renderApp({ seenGuides: ['needsAnswer'] });
    const q = (await h.settle(h.api.getQuestionQueue()))[0];
    expect(q.kind).toBe('who');
    await h.go('home', 'NeedsAnswer');
    expect(h.text()).toContain('Question 1 of');
    await h.type('question-name', 'Zed Newperson');
    await h.press('question-save');
    const p = (await h.settle(h.api.listPersons('Zed')))[0];
    expect(p?.display_name).toBe('Zed Newperson');
    const tx = await h.settle(h.api.getTransaction(q.transaction_id!));
    expect(tx.person_id).toBe(p.id);
    await h.unmount();
  }, 30000);

  test('mock api: a wrong transaction id is refused', async () => {
    const api = createMockApi({ latencyMs: 0 });
    const q = (await api.getQuestionQueue())[0];
    await expect(
      api.answerQuestion(q.id, { new_person_name: 'X', transaction_id: 'nope' }),
    ).rejects.toMatchObject({ status: 409 });
  });

  test('Dues has To get and To give; Regular payments is one list reached from To give', async () => {
    const h = await renderApp({ seenGuides: ['money2'] });
    await h.go('home', 'Money');
    expect(h.text()).toContain('To get');
    expect(h.text()).toContain('To give');
    expect(h.text()).not.toContain('To receive');
    expect(h.text()).not.toContain('Regular payments');
    await h.pressText('To give');
    expect(h.text()).toContain('Regular payments');
    await h.press('money-regular');
    expect(h.text()).toContain('Next 30 days');
    for (const f of ['Bills', 'EMIs', 'Subscriptions']) {
      expect(h.text()).toContain(f);
    }
    // the old three screens are gone as separate buttons
    expect(h.has('regular-bills')).toBe(false);
    expect(h.has('regular-subs')).toBe(false);
    expect(h.has('regular-dues')).toBe(false);
    await h.unmount();
  }, 30000);

  test('alert choices open, and Maya opens from a notification', async () => {
    const h = await renderApp({ seenGuides: ['notifTypes'] });
    await h.go('home', 'NotificationTypes');
    expect(h.text()).toContain('Choose your alerts');
    expect(h.text()).toContain('Security alert');
    await h.go('home', 'Maya', { context: 'x' });
    expect(h.text()).toContain('Ask me anything about your money');
    await h.unmount();
  }, 30000);
});
