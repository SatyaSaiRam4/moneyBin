import type { StringKey, Vars } from '../../i18n';
import type { AppNotification } from '../../api/peopleTypes';

type T = (key: StringKey, vars?: Vars) => string;

const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/**
 * Words for one alert. The server sends keys + params only; amounts go through `money` so privacy
 * mode masks them. Pass `hide` for lock-screen text: nothing but a generic line.
 */
export function notificationText(
  n: AppNotification,
  t: T,
  money: (paise: number) => string,
): { title: string; body: string } {
  const p = n.params;
  const who = str(p.person_name) ?? str(p.counterparty) ?? t('nc.someone');
  const days = num(p.days);
  const when = p.overdue
    ? t('notif.when.late', { n: Math.abs(days) })
    : days <= 0
    ? t('notif.when.today')
    : days === 1
    ? t('notif.when.tomorrow')
    : t('notif.when.in', { n: days });
  const vars: Vars = {
    who,
    amount: money(num(p.amount_paise)),
    owed: money(num(p.owed_paise)),
    name: str(p.name) ?? '',
    label: str(p.label) ?? '',
    when,
  };
  let bodyKey = n.body_key;
  if (n.type === 'possible_repayment') {
    bodyKey = `${n.body_key}.${p.direction === 'out' ? 'out' : 'in'}`;
    vars.amount = money(num(p.match_amount_paise) || num(p.amount_paise));
  }
  return {
    title: t(n.title_key as StringKey),
    body: t(bodyKey as StringKey, vars),
  };
}

/** Where a tap on the alert should go (moneytrack:// link used by local notifications). */
export function notificationLink(n: AppNotification): string {
  switch (n.entity_type) {
    case 'transaction':
      return `moneytrack://transaction/${n.entity_id}`;
    case 'question':
      return 'moneytrack://needs-answer';
    case 'repayment_match':
    case 'obligation':
      return 'moneytrack://money';
    case 'recurring':
      return 'moneytrack://recurring';
    default:
      return 'moneytrack://notifications';
  }
}

/**
 * ONE short line for the Notification Centre list (same words as the phone notification):
 * "Got ₹500 · Ravi", "Paid ₹200 · who was it?". Other alerts use their short title (plus a name when they have one).
 */
export function notificationLine(
  n: AppNotification,
  t: T,
  money: (paise: number) => string,
): string {
  const p = n.params;
  const amount = money(num(p.amount_paise));
  const who = str(p.person_name) ?? str(p.counterparty);
  const incoming = p.direction === 'in';
  if (n.type === 'incoming_transaction' || n.type === 'outgoing_transaction') {
    return t(incoming ? 'nc.line.got' : 'nc.line.paid', {
      amount,
      who: who ?? t('nc.someone'),
    });
  }
  if (n.type === 'unknown_counterparty') {
    return t(incoming ? 'nc.line.askIn' : 'nc.line.askOut', { amount });
  }
  const title = t(n.title_key as StringKey);
  const extra = str(p.name) ?? str(p.person_name) ?? str(p.label);
  return extra ? `${title} · ${extra}` : title;
}
