/** Notification Centre: one line per item; payment items never become a second phone notification. */
import type { AppNotification } from '../src/api/peopleTypes';
import { translate, type StringKey } from '../src/i18n';
import { notificationLine } from '../src/screens/people/notifText';
import { localNotify } from '../src/native/localNotify';
import { IN_APP_ONLY, syncAlerts } from '../src/services/notificationSync';

jest.mock('../src/native/localNotify', () => ({
  localNotify: { isSupported: () => true, show: jest.fn(async () => undefined) },
}));

const t = (k: StringKey, v?: Record<string, string | number>) => translate('en', k, v);
const money = (p: number) => `₹${p / 100}`;

const note = (type: string, params: Record<string, unknown> = {}, over: Partial<AppNotification> = {}) =>
  ({
    id: `n-${type}`,
    type,
    title_key: `notif.${type}.title`,
    body_key: `notif.${type}.body`,
    params,
    entity_type: 'transaction',
    entity_id: 't1',
    action_state: 'none',
    created_at: new Date().toISOString(),
    read_at: null,
    resolved_at: null,
    maya_link: 'x',
    ...over,
  }) as AppNotification;

describe('notificationLine', () => {
  test('one short line per item, same words as the phone notification', () => {
    expect(notificationLine(note('incoming_transaction', { amount_paise: 50000, direction: 'in', counterparty: 'Ravi' }), t, money)).toBe('Got ₹500 · Ravi');
    expect(notificationLine(note('outgoing_transaction', { amount_paise: 20000, direction: 'out', person_name: 'Shop' }), t, money)).toBe('Paid ₹200 · Shop');
    expect(notificationLine(note('unknown_counterparty', { amount_paise: 50000, direction: 'in' }), t, money)).toBe('Got ₹500 · who sent it?');
    expect(notificationLine(note('unknown_counterparty', { amount_paise: 20000, direction: 'out' }), t, money)).toBe('Paid ₹200 · who was it?');
  });

  test('privacy: amounts go through the money masker', () => {
    expect(notificationLine(note('incoming_transaction', { amount_paise: 50000, direction: 'in' }), t, () => '₹ ••••')).toBe('Got ₹ •••• · someone');
  });

  test('other alerts use their short title (+ a name when they have one)', () => {
    expect(notificationLine(note('bill_reminder', { name: 'Electricity' }), t, money)).toContain('Electricity');
  });
});

describe('syncAlerts', () => {
  test('payment items are in-app only: no phone notification for them (the phone already shows ONE)', async () => {
    const items = [
      note('incoming_transaction'),
      note('outgoing_transaction'),
      note('unknown_counterparty'),
      note('missing_purpose'),
      note('bill_reminder', { name: 'Rent', days: 1, amount_paise: 100 }),
    ];
    const api = {
      checkNotifications: async () => ({}),
      listNotifications: async () => ({ items, unread_count: items.length }),
    };
    const n = await syncAlerts(api as never, t as never, { privacyMode: false });
    expect(n).toBe(5);
    const shown = (localNotify.show as jest.Mock).mock.calls.map(c => c[0].id);
    expect(shown).toEqual(['centre:n-bill_reminder']);
    expect(IN_APP_ONLY).toContain('unknown_counterparty');
  });
});
