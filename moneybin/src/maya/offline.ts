/**
 * Maya without internet. Local first: these are the things the phone can do alone, and what to say about the rest.
 *
 * - Works offline: greetings, stop, opening a screen, language, privacy mode, and recording a cash payment that has
 *   no person in it (the card still asks for "Yes"; the app queues the save until it is online).
 * - Read-only information from the last sync may be shown, but ALWAYS labelled with how old it is
 *   (`maya.offline.stale`). Maya never states a cached total as if it were fresh.
 * - Anything else (questions about money, people, dues) needs the backend: say so plainly, never guess.
 */
import type { MayaIntent } from './router';

export type OfflineVerdict = 'yes' | 'queue' | 'no';

/** Can the phone handle this on its own? 'queue' = yes, but saving waits for internet (after the Yes tap). */
export function offlineSupport(intent: MayaIntent | null): OfflineVerdict {
  if (!intent) {
    return 'no';
  }
  switch (intent.type) {
    case 'stop':
    case 'greeting':
    case 'navigate':
    case 'language':
    case 'privacy':
      return 'yes';
    case 'addCash':
      return intent.person ? 'no' : 'queue';
    default:
      return 'no';
  }
}

/** The i18n key to say when the phone is offline and cannot do it. */
export function offlineMessageKey(intent: MayaIntent | null): string {
  return offlineSupport(intent) === 'no'
    ? 'maya.offline.later'
    : 'maya.offline.notice';
}

/** "3:40 pm" for the stale-data label (local time, 12 hour, no seconds). */
export function staleTime(at: Date): string {
  const h = at.getHours();
  const m = at.getMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${
    h >= 12 ? 'pm' : 'am'
  }`;
}

/**
 * What Maya must say INSTEAD of running a routed intent, or null to run it. Online: always null. Offline: null for
 * what the phone can do alone ('yes' / 'queue'); the plain "that needs internet" line for the rest.
 */
export function offlineBlock(
  intent: MayaIntent | null,
  online: boolean,
): string | null {
  if (!intent || online || offlineSupport(intent) !== 'no') {
    return null;
  }
  return offlineMessageKey(intent);
}
