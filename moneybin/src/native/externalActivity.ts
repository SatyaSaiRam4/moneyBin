/**
 * Tracks system screens we deliberately open (biometric/device-credential prompt, file and
 * contact pickers, Android settings). While one is open the app goes to the background, which
 * must not trigger the app lock's "lock after N minutes in background" rule.
 */
let open = 0;
let lastClosedAt = 0;

export const externalActivity = {
  async run<T>(fn: () => Promise<T>): Promise<T> {
    open += 1;
    try {
      return await fn();
    } finally {
      open -= 1;
      lastClosedAt = Date.now();
    }
  },
  /** Mark that a system screen was opened without awaiting its result (e.g. Settings). */
  mark(): void {
    lastClosedAt = Date.now() + 60_000;
  },
  /** True while a system screen is open, or for a short grace period after it closes. */
  isActive(graceMs = 1500): boolean {
    return open > 0 || Date.now() - lastClosedAt < graceMs;
  },
  /** Testing hook. */
  reset(): void {
    open = 0;
    lastClosedAt = 0;
  },
};
