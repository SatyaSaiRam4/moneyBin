import type { Transaction } from '../../api/types';

/** Totals for the payments in view: only payments that went through are counted. */
export function paymentTotals(items: Transaction[]) {
  let paid = 0;
  let got = 0;
  items.forEach(x => {
    if (x.status !== 'success') {
      return;
    }
    if (x.direction === 'out') {
      paid += x.amount_paise;
    } else {
      got += x.amount_paise;
    }
  });
  return { paid, got };
}

/** Filters the server cannot do (account), applied on the loaded page. */
export function applyLocalFilters(
  items: Transaction[],
  opts: { accountId?: string | null; hiddenIds?: Set<string> },
): Transaction[] {
  return items.filter(
    x =>
      !(opts.hiddenIds && opts.hiddenIds.has(x.id)) &&
      (!opts.accountId ||
        (opts.accountId === 'none'
          ? x.account_id === null
          : x.account_id === opts.accountId)),
  );
}
