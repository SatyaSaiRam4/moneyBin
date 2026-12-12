/**
 * Split maths in integer paise, identical to Backend/app/services/splits.py:
 * remainders go to the largest fractional remainder first (ties: earlier participant),
 * so splits always sum exactly to the amount.
 */
import type { SplitMethod } from './types';

export const PERCENT_TOTAL = 10000; // basis points: 100% = 10000

/** Proportional allocation that sums exactly to `amount`. */
export function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || total <= 0) {
    return weights.map(() => 0);
  }
  const base = weights.map(w => Math.floor((amount * w) / total));
  const rems = weights.map(w => (amount * w) % total);
  let left = amount - base.reduce((a, b) => a + b, 0);
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => rems[b] - rems[a] || a - b);
  for (const i of order) {
    if (left <= 0) {
      break;
    }
    base[i] += 1;
    left -= 1;
  }
  return base;
}

export interface SplitPreview {
  owed: number[];
  /** What is still unassigned (exact: paise; percent: basis points). 0 when valid. */
  remainder: number;
  valid: boolean;
  message: string | null;
}

/** Live preview for the split editor; mirrors server validation. */
export function previewSplit(
  amount: number,
  method: SplitMethod,
  values: (number | null)[],
): SplitPreview {
  const n = values.length;
  if (n === 0) {
    return {
      owed: [],
      remainder: amount,
      valid: false,
      message: 'Pick at least one person',
    };
  }
  if (method === 'equal') {
    return {
      owed: allocate(
        amount,
        values.map(() => 1),
      ),
      remainder: 0,
      valid: amount > 0,
      message: null,
    };
  }
  const vals = values.map(v => (v === null || v < 0 ? 0 : v));
  const sum = vals.reduce((a, b) => a + b, 0);
  if (method === 'exact') {
    const remainder = amount - sum;
    return {
      owed: vals,
      remainder,
      valid: remainder === 0 && amount > 0,
      message: remainder === 0 ? null : remainder > 0 ? 'left' : 'over',
    };
  }
  if (method === 'percent') {
    const remainder = PERCENT_TOTAL - sum;
    return {
      owed: allocate(amount, vals),
      remainder,
      valid: remainder === 0 && amount > 0,
      message: remainder === 0 ? null : remainder > 0 ? 'left' : 'over',
    };
  }
  // shares
  return {
    owed: allocate(amount, vals),
    remainder: 0,
    valid: sum > 0 && amount > 0,
    message: sum > 0 ? null : 'Give someone at least one share',
  };
}

/** Throws a message when the split is invalid (used by the mock API). */
export function computeSplit(
  amount: number,
  method: SplitMethod,
  values: (number | null | undefined)[],
): number[] {
  if (!values.length) {
    throw new Error('at least one participant is required');
  }
  if (method === 'equal') {
    return allocate(
      amount,
      values.map(() => 1),
    );
  }
  if (values.some(v => v === null || v === undefined || v < 0)) {
    throw new Error(
      `every participant needs a non-negative value for a '${method}' split`,
    );
  }
  const vals = values as number[];
  const sum = vals.reduce((a, b) => a + b, 0);
  if (method === 'exact') {
    if (sum !== amount) {
      throw new Error(`exact amounts sum to ${sum} paise, expected ${amount}`);
    }
    return [...vals];
  }
  if (method === 'percent' && sum !== PERCENT_TOTAL) {
    throw new Error(`percentages sum to ${sum / 100}%, expected 100%`);
  }
  if (sum <= 0) {
    throw new Error('shares must not all be zero');
  }
  return allocate(amount, vals);
}

type Edge = [string, string, number];

/** Debts for one expense from (member, paid, owed) rows: debtors matched to creditors in order. */
export function expenseEdges(parts: [string, number, number][]): Edge[] {
  const debtors: [string, number][] = [];
  const creditors: [string, number][] = [];
  parts.forEach(([m, paid, owed]) => {
    const net = paid - owed;
    if (net < 0) {
      debtors.push([m, -net]);
    } else if (net > 0) {
      creditors.push([m, net]);
    }
  });
  const out: Edge[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const take = Math.min(debtors[i][1], creditors[j][1]);
    out.push([debtors[i][0], creditors[j][0], take]);
    debtors[i][1] -= take;
    creditors[j][1] -= take;
    if (debtors[i][1] === 0) {
      i++;
    }
    if (creditors[j][1] === 0) {
      j++;
    }
  }
  return out;
}

/** Net each pair of members' raw debts. */
export function pairwiseTransfers(edges: Edge[]): Edge[] {
  const m = new Map<string, number>();
  edges.forEach(([a, b, amt]) => {
    if (a === b || !amt) {
      return;
    }
    const [x, y] = a < b ? [a, b] : [b, a];
    const key = `${x}|${y}`;
    m.set(key, (m.get(key) ?? 0) + (a === x ? amt : -amt));
  });
  const out: Edge[] = [];
  m.forEach((net, key) => {
    const [x, y] = key.split('|');
    if (net > 0) {
      out.push([x, y, net]);
    } else if (net < 0) {
      out.push([y, x, -net]);
    }
  });
  return out.sort((p, q) => q[2] - p[2]);
}

/** Few transfers: largest debtor pays largest creditor until everyone is settled. */
export function simplifyDebts(
  net: Map<string, number>,
  order: string[],
): Edge[] {
  const rank = new Map(order.map((m, i) => [m, i]));
  const debt = new Map<string, number>();
  const cred = new Map<string, number>();
  net.forEach((v, m) => {
    if (v < 0) {
      debt.set(m, -v);
    } else if (v > 0) {
      cred.set(m, v);
    }
  });
  const pick = (mp: Map<string, number>) =>
    [...mp.entries()].sort(
      (a, b) => b[1] - a[1] || (rank.get(a[0]) ?? 0) - (rank.get(b[0]) ?? 0),
    )[0][0];
  const out: Edge[] = [];
  while (debt.size && cred.size) {
    const d = pick(debt);
    const c = pick(cred);
    const take = Math.min(debt.get(d)!, cred.get(c)!);
    out.push([d, c, take]);
    debt.set(d, debt.get(d)! - take);
    cred.set(c, cred.get(c)! - take);
    if (!debt.get(d)) {
      debt.delete(d);
    }
    if (!cred.get(c)) {
      cred.delete(c);
    }
  }
  return out;
}
