/** Localized date helpers (wrap src/utils/date with translated words). */
import {
  addDaysToKey,
  dayHeading,
  dayKeyStartISO,
  formatDate,
  istDayKey,
  istHour,
  toIST,
} from '../utils/date';
import type { StringKey } from './en';

type T = (key: StringKey, vars?: Record<string, string | number>) => string;

const WEEKDAY_KEYS = [
  'ui.day.sun',
  'ui.day.mon',
  'ui.day.tue',
  'ui.day.wed',
  'ui.day.thu',
  'ui.day.fri',
  'ui.day.sat',
] as const;

const MONTH_KEYS = [
  'ui.month.1',
  'ui.month.2',
  'ui.month.3',
  'ui.month.4',
  'ui.month.5',
  'ui.month.6',
  'ui.month.7',
  'ui.month.8',
  'ui.month.9',
  'ui.month.10',
  'ui.month.11',
  'ui.month.12',
] as const;

/** "Thursday, 11 December" */
export function longToday(t: T, now: Date = new Date()): string {
  const d = toIST(now);
  return t('ui.dateLong', {
    weekday: t(WEEKDAY_KEYS[d.getUTCDay()]),
    day: d.getUTCDate(),
    month: t(MONTH_KEYS[d.getUTCMonth()]),
  });
}

/**
 * Day heading in the user's language: "Today" / "Yesterday" / "Fri, 11 Dec" in English (as before),
 * "ఈరోజు" / "నిన్న" / "శుక్రవారం, 11 డిసెంబర్" in Telugu, and the same in Hindi.
 */
export function localDayHeading(
  t: T,
  lang: string,
  key: string,
  now: Date = new Date(),
): string {
  const today = istDayKey(now);
  if (key === today) {
    return t('add.today');
  }
  if (key === addDaysToKey(today, -1)) {
    return t('add.yesterday');
  }
  if (lang === 'en') {
    return dayHeading(key, now);
  }
  const d = toIST(dayKeyStartISO(key));
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  const date = `${d.getUTCDate()} ${t(MONTH_KEYS[d.getUTCMonth()])}${
    sameYear ? '' : ` ${d.getUTCFullYear()}`
  }`;
  return `${t(WEEKDAY_KEYS[d.getUTCDay()])}, ${date}`;
}

/** "18 Dec" in English (as before); "18 డిసెంబర్" / "18 दिसंबर" in Telugu / Hindi. */
export function localDate(t: T, lang: string, iso: string): string {
  if (lang === 'en') {
    return formatDate(iso);
  }
  const d = toIST(iso);
  return `${d.getUTCDate()} ${t(MONTH_KEYS[d.getUTCMonth()])}`;
}

/** "December 2026" from "2026-12". */
export function monthName(t: T, monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return t('ui.monthYear', { month: t(MONTH_KEYS[m - 1]), year: y });
}

export function greetingText(t: T, now: Date = new Date()): string {
  const h = istHour(now);
  return t(
    h < 12 ? 'ui.goodMorning' : h < 17 ? 'ui.goodAfternoon' : 'ui.goodEvening',
  );
}

export function relTime(
  t: T,
  iso: string | null,
  now: Date = new Date(),
): string {
  if (!iso) {
    return t('ui.never');
  }
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) {
    return t('ui.justNow');
  }
  if (min < 60) {
    return t('ui.minAgo', { n: min });
  }
  const h = Math.floor(min / 60);
  if (h < 24) {
    return t('ui.hAgo', { n: h });
  }
  const d = Math.floor(h / 24);
  return t(d === 1 ? 'ui.dayAgo' : 'ui.daysAgo', { n: d });
}
