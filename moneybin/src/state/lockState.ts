/** Is the app lock showing right now? Maya never speaks (or listens) while it is. */
let locked = false;
const subs = new Set<(l: boolean) => void>();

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
