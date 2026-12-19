import type { Obligation, Person, Transaction } from '../../api/types';

export type PeopleFilter = 'all' | 'owe' | 'iowe';

export interface NetPos {
  receivable: number;
  payable: number;
  hasAny: boolean;
}

export interface LastActivity {
  at: string;
  amount: number;
  direction: 'in' | 'out';
}

export interface PersonRow {
  person: Person;
  /** >0 they owe you, <0 you owe them. */
  net: number;
  last: LastActivity | null;
}

/** Newest payment per person (from a recent payments page). */
export function lastActivityMap(txns: Transaction[]): Map<string, LastActivity> {
  const map = new Map<string, LastActivity>();
  txns.forEach(x => {
    if (!x.person_id) {
      return;
    }
    const cur = map.get(x.person_id);
    if (!cur || x.occurred_at > cur.at) {
      map.set(x.person_id, {
        at: x.occurred_at,
        amount: x.amount_paise,
        direction: x.direction === 'in' ? 'in' : 'out',
      });
    }
  });
  return map;
}

/** Rows sorted by latest activity (people with no activity last, A–Z), then filtered. */
export function buildPeopleRows(
  persons: Person[],
  positions: Map<string, NetPos>,
  last: Map<string, LastActivity>,
  filter: PeopleFilter,
): PersonRow[] {
  const rows: PersonRow[] = persons.map(p => {
    const pos = positions.get(p.id);
    return {
      person: p,
      net: pos ? pos.receivable - pos.payable : 0,
      last: last.get(p.id) ?? null,
    };
  });
  const filtered = rows.filter(r =>
    filter === 'owe' ? r.net > 0 : filter === 'iowe' ? r.net < 0 : true,
  );
  return filtered.sort((a, b) => {
    if (a.last && b.last) {
      return (
        (a.last.at < b.last.at ? 1 : a.last.at > b.last.at ? -1 : 0) ||
        a.person.display_name.localeCompare(b.person.display_name)
      );
    }
    if (a.last) {
      return -1;
    }
    if (b.last) {
      return 1;
    }
    return a.person.display_name.localeCompare(b.person.display_name);
  });
}

export function totalsOf(positions: Map<string, NetPos>) {
  let r = 0;
  let p = 0;
  positions.forEach(v => {
    const net = v.receivable - v.payable;
    if (net > 0) {
      r += net;
    } else {
      p -= net;
    }
  });
  return { receive: r, pay: p };
}

// re-export type helper for callers building positions
export type { Obligation };
