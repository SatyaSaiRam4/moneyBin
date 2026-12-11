/**
 * Date helpers. All display is in Asia/Kolkata (fixed UTC+05:30, no DST).
 */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** A Date whose UTC fields equal the wall-clock time in IST. */
export function toIST(input: string | Date | number): Date {
  const d = input instanceof Date ? input : new Date(input);
  return new Date(d.getTime() + IST_OFFSET_MS);
}

/** 'YYYY-MM-DD' of the IST calendar day. */
export function istDayKey(input: string | Date | number): string {
  const d = toIST(input);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
    d.getUTCDate(),
  )}`;
}

/** 'YYYY-MM' of the IST month. */
export function istMonthKey(
  input: string | Date | number = new Date(),
): string {
  return istDayKey(input).slice(0, 7);
}

/** ISO UTC instant for an IST wall-clock time. */
export function istToUtcISO(
  y: number,
  m1: number,
  d: number,
  hh = 0,
  mm = 0,
): string {
  return new Date(Date.UTC(y, m1 - 1, d, hh, mm) - IST_OFFSET_MS).toISOString();
}

/** ISO UTC instant for the start of an IST day key 'YYYY-MM-DD'. */
export function dayKeyStartISO(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return istToUtcISO(y, m, d);
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(
    t.getUTCDate(),
  )}`;
}

export function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthRange(monthKey: string): { from: string; to: string } {
  return {
    from: `${monthKey}-01`,
    to: `${monthKey}-${pad(daysInMonth(monthKey))}`,
  };
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}

export function monthLabel(monthKey: string, long = true): string {
  const [y, m] = monthKey.split('-').map(Number);
  return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`;
}

/** "8 Dec" / "8 Dec 2025" */
export function formatDate(input: string | Date, withYear = false): string {
  const d = toIST(input);
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return withYear ? `${base} ${d.getUTCFullYear()}` : base;
}

export function formatDayKey(key: string, withYear = false): string {
  return formatDate(dayKeyStartISO(key), withYear);
}

/** "9:05 PM" */
export function formatTime(input: string | Date): string {
  const d = toIST(input);
  const h = d.getUTCHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

export function formatDateTime(input: string | Date): string {
  return `${formatDate(input, true)}, ${formatTime(input)}`;
}

/** "Today" / "Yesterday" / "Mon, 8 Dec" for list section headers. */
export function dayHeading(key: string, now: Date = new Date()): string {
  const today = istDayKey(now);
  if (key === today) {
    return 'Today';
  }
  if (key === addDaysToKey(today, -1)) {
    return 'Yesterday';
  }
  const d = toIST(dayKeyStartISO(key));
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return `${WEEKDAYS[d.getUTCDay()]}, ${formatDayKey(key, !sameYear)}`;
}

export function weekdayShort(key: string): string {
  return WEEKDAYS[toIST(dayKeyStartISO(key)).getUTCDay()];
}

export function istHour(now: Date = new Date()): number {
  return toIST(now).getUTCHours();
}

export function greeting(now: Date = new Date()): string {
  const h = istHour(now);
  if (h < 12) {
    return 'Good morning';
  }
  if (h < 17) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

export function relativeTime(
  iso: string | null,
  now: Date = new Date(),
): string {
  if (!iso) {
    return 'never';
  }
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) {
    return 'just now';
  }
  if (min < 60) {
    return `${min} min ago`;
  }
  const h = Math.floor(min / 60);
  if (h < 24) {
    return `${h} h ago`;
  }
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** Remaining days in the IST month including today. */
export function remainingDaysInMonth(now: Date = new Date()): number {
  const key = istDayKey(now);
  return daysInMonth(key.slice(0, 7)) - Number(key.slice(8, 10)) + 1;
}

/** Validate 'YYYY-MM-DD'. */
export function isDayKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return false;
  }
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(`${y}-${pad(m)}`);
}
