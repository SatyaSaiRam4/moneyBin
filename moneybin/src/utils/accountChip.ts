import type { Account } from '../api/types';

/**
 * The "All accounts ▾" chip is only useful when there is something to choose between.
 * With 0 or 1 account it is hidden and everything is for that account.
 */
export function showAccountChip(accounts: readonly Account[] | undefined | null): boolean {
  return (accounts?.length ?? 0) >= 2;
}
