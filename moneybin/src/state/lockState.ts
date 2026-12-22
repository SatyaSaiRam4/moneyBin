/** Is the app lock showing right now? Maya never speaks (or listens) while it is. */
let locked = false;
const subs = new Set<(l: boolean) => void>();

/**
 * Was the lock opened in this JS runtime, and when did the app last go to the background? The Maya card
 * on a payment notification (QuickMayaActivity) runs in the same runtime: it skips its own fingerprint
 * check only while the app's lock is open and the "lock again after" time has not passed.
 */
let openedThisRun = false;
let backgroundSince: number | null = null;

export const isAppLocked = () => locked;

export function setAppLocked(l: boolean) {
  if (l !== locked) {
    locked = l;
    subs.forEach(s => s(l));
  }
}

export function onLockChange(fn: (l: boolean) => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** The user opened the lock (PIN or fingerprint), in the app or on the Maya card. */
export function markUnlocked() {
  openedThisRun = true;
}

/** The app went to the background (time) or came back (null). */
export function noteBackground(at: number | null) {
  backgroundSince = at;
}

/** True while an earlier unlock still counts (same rule as the app: "lock again after N minutes"). */
export function unlockStillValid(timeoutMin: number, now = Date.now()): boolean {
  if (!openedThisRun || locked) {
    return false;
  }
  return backgroundSince === null || now - backgroundSince < timeoutMin * 60000;
}

/** Tests only. */
export function resetLockStateForTests() {
  locked = false;
  openedThisRun = false;
  backgroundSince = null;
}
