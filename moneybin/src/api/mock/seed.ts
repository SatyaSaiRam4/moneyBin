import type {
  AppSource,
  Category,
  Direction,
  Person,
  Transaction,
  TxnKind,
  TxnSource,
  TxnStatus,
} from '../types';
import { addDaysToKey, istDayKey, istToUtcISO, toIST } from '../../utils/date';
import { uuid } from '../../utils/id';
import type { MockDb } from './db';
import { rebuildDerived } from './rules';
import { seedCaptureSample } from './mockCapture';

const CATEGORY_NAMES: [string, string, string][] = [
  ['Food & Dining', 'food', '#E3B26B'],
  ['Groceries', 'basket', '#7FC8A9'],
  ['Fuel', 'fuel', '#D4B483'],
  ['Rent', 'home', '#B9A2D8'],
  ['Shopping', 'bag', '#E58F8F'],
  ['Bills & Utilities', 'bolt', '#8FB8E5'],
  ['Travel', 'plane', '#9AD1D4'],
  ['Entertainment', 'film', '#E8A3C8'],
  ['Health', 'heart', '#A8D5A2'],
  ['EMI & Loans', 'bank', '#C9A97A'],
  ['Gifts', 'gift', '#F0C987'],
  ['Salary', 'wallet', '#7FC8A9'],
  ['Transfers', 'swap', '#8E8A83'],
  ['Personal', 'user', '#C7B8A1'],
  ['Other', 'dot', '#8E8A83'],
];

/* eslint-disable no-bitwise -- PRNG needs bit ops */
/** Small deterministic PRNG so demo data (and tests) are stable. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* eslint-enable no-bitwise */

/** The year whose 1–9 December holds the blueprint "Sagar" story (current year once Dec 9 has passed). */
export function sagarYear(now: Date): number {
  const ist = toIST(now);
  const y = ist.getUTCFullYear();
  const dec10 = Date.UTC(y, 11, 10);
  return ist.getTime() >= dec10 ? y : y - 1;
}

export function createSeedDb(nowFn: () => Date = () => new Date()): MockDb {
  const now = nowFn();
  const rand = mulberry32(20241201);
  const iso = now.toISOString();
  const today = istDayKey(now);

  const categories: Category[] = CATEGORY_NAMES.map(([name, icon, color]) => ({
    id: uuid(),
    name,
    icon,
    color,
    is_system: true,
  }));
  const cat = (name: string) => categories.find(c => c.name === name)!;

  const accounts = [
    {
      label: 'HDFC Savings',
      type: 'bank' as const,
      masked: 'XX4821',
      open: 12500000,
    },
    {
      label: 'SBI Salary',
      type: 'bank' as const,
      masked: 'XX1093',
      open: 4500000,
    },
    {
      label: 'Paytm Wallet',
      type: 'wallet' as const,
      masked: null,
      open: 150000,
    },
    { label: 'Cash', type: 'cash' as const, masked: null, open: 500000 },
    {
      label: 'ICICI Amazon Pay Card',
      type: 'credit_card' as const,
      masked: 'XX7760',
      open: 0,
    },
  ].map(a => ({
    id: uuid(),
    type: a.type,
    label: a.label,
    masked_number: a.masked,
    currency: 'INR',
    opening_balance_paise: a.open,
    created_at: iso,
  }));
  const acc = (label: string) => accounts.find(a => a.label === label)!.id;

  const person = (
    display_name: string,
    aliases: [string, boolean][],
    note: string | null = null,
  ): Person => ({
    id: uuid(),
    display_name,
    contact_ref: null,
    note,
    aliases: aliases.map(([value, confirmed]) => ({
      id: uuid(),
      alias_type: value.includes('@') ? 'upi_id' : 'name',
      value,
      confirmed,
    })),
    created_at: iso,
  });
  const sagarK = person(
    'Sagar K',
    [
      ['sagar.k@ybl', true],
      ['sagark99@okaxis', false],
    ],
    'College friend',
  );
  const sagarM = person(
    'Sagar M',
    [['sagarm@paytm', true]],
    'Office — design team',
  );
  const priya = person('Priya', [['priya.r@okicici', true]], 'Cousin');
  const ravi = person(
    'Ravi',
    [['ravi.roomie@ybl', true]],
    'Roommate — rent & bills',
  );
  const amma = person('Amma', [['lakshmi.s@oksbi', true]]);
  const kiran = person('Kiran', [['kiran.dev@okhdfcbank', false]]);
  const persons = [sagarK, sagarM, priya, ravi, amma, kiran];

  const transactions: Transaction[] = [];
  const add = (p: {
    at: string;
    amount: number; // rupees
    direction: Direction;
    kind: TxnKind;
    app?: AppSource | null;
    person?: Person | null;
    counterparty?: string | null;
    category?: string | null;
    note?: string | null;
    status?: TxnStatus;
    source?: TxnSource;
    needs_review?: boolean;
    account?: string | null;
    reference?: string | null;
  }): Transaction => {
    const app = p.app ?? null;
    const t: Transaction = {
      id: uuid(),
      account_id: p.account
        ? acc(p.account)
        : app === 'paytm'
        ? acc('Paytm Wallet')
        : app === 'cash'
        ? acc('Cash')
        : acc('HDFC Savings'),
      person_id: p.person?.id ?? null,
      person_name: p.person?.display_name ?? null,
      amount_paise: Math.round(p.amount * 100),
      currency: 'INR',
      direction: p.direction,
      kind: p.kind,
      status: p.status ?? 'success',
      occurred_at: p.at,
      reference:
        p.reference === undefined
          ? app && app !== 'cash'
            ? String(400000000000 + Math.floor(rand() * 99999999999))
            : null
          : p.reference,
      counterparty_raw:
        p.counterparty ??
        (p.person
          ? p.person.aliases.find(a => a.alias_type === 'upi_id')?.value ?? null
          : null),
      note: p.note ?? null,
      source_memo: null,
      category_id: p.category ? cat(p.category).id : null,
      category_name: p.category ?? null,
      tags: [],
      source: p.source ?? (app === 'cash' ? 'manual' : 'notification'),
      app_source: app,
      needs_review: p.needs_review ?? false,
      merged_into_id: null,
      splits: [],
      created_at: p.at,
      updated_at: p.at,
    };
    transactions.push(t);
    return t;
  };

  // -------- The blueprint Sagar story (Dec 1–9) --------
  const sy = sagarYear(now);
  add({
    at: istToUtcISO(sy, 12, 1, 19, 10),
    amount: 5000,
    direction: 'out',
    kind: 'loan_given',
    app: 'paytm',
    person: sagarK,
    note: 'Loan — bike repair',
  });
  add({
    at: istToUtcISO(sy, 12, 3, 21, 40),
    amount: 2000,
    direction: 'out',
    kind: 'shared_expense',
    app: 'phonepe',
    person: sagarK,
    category: 'Food & Dining',
    note: 'Dinner at Paradise',
  });
  add({
    at: istToUtcISO(sy, 12, 5, 9, 15),
    amount: 3000,
    direction: 'in',
    kind: 'repayment_received',
    app: 'gpay',
    person: sagarK,
    note: 'Partial repayment',
  });
  add({
    at: istToUtcISO(sy, 12, 7, 18, 5),
    amount: 1500,
    direction: 'out',
    kind: 'gift_given',
    app: 'phonepe',
    person: sagarK,
    category: 'Gifts',
    note: 'Birthday gift',
  });
  add({
    at: istToUtcISO(sy, 12, 9, 20, 30),
    amount: 3000,
    direction: 'in',
    kind: 'gift_received',
    app: 'gpay',
    person: sagarK,
    category: 'Gifts',
    note: 'Gift received',
  });

  // -------- Monthly fixtures for the last two months --------
  const monthsBack = [1, 0];
  const ist = toIST(now);
  for (const back of monthsBack) {
    const d = new Date(
      Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - back, 1),
    );
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const at = (day: number, hh: number, mm = 0) =>
      istToUtcISO(y, m, day, hh, mm);
    const notFuture = (s: string) => s <= iso;
    const s1 = at(1, 10, 5);
    if (notFuture(s1)) {
      add({
        at: s1,
        amount: 85000,
        direction: 'in',
        kind: 'income',
        app: 'bank',
        counterparty: 'ACME TECHNOLOGIES PVT LTD',
        category: 'Salary',
        note: 'Salary',
        source: 'csv_import',
        account: 'SBI Salary',
      });
    }
    const r = at(2, 8, 30);
    if (notFuture(r)) {
      add({
        at: r,
        amount: 9000,
        direction: 'out',
        kind: 'expense',
        app: 'gpay',
        person: ravi,
        category: 'Rent',
        note: 'Rent share',
      });
    }
    const n = at(6, 0, 15);
    if (notFuture(n)) {
      add({
        at: n,
        amount: 649,
        direction: 'out',
        kind: 'expense',
        app: 'bank',
        counterparty: 'NETFLIX.COM',
        category: 'Entertainment',
        note: 'Netflix',
        source: 'sms',
        account: 'ICICI Amazon Pay Card',
      });
    }
    const e = at(5, 7, 0);
    if (notFuture(e)) {
      add({
        at: e,
        amount: 4200,
        direction: 'out',
        kind: 'expense',
        app: 'bank',
        counterparty: 'BAJAJ FINANCE EMI',
        category: 'EMI & Loans',
        note: 'Bike EMI',
        source: 'sms',
        account: 'SBI Salary',
      });
    }
  }

  // -------- Everyday spending (deterministic) --------
  const merchants: [string, string, number, number, AppSource][] = [
    ['SWIGGY', 'Food & Dining', 180, 650, 'phonepe'],
    ['ZOMATO', 'Food & Dining', 220, 720, 'gpay'],
    ['BIGBASKET', 'Groceries', 600, 2400, 'gpay'],
    ['DMART', 'Groceries', 450, 3200, 'phonepe'],
    ['INDIAN OIL PETROL PUMP', 'Fuel', 500, 1500, 'paytm'],
    ['UBER INDIA', 'Travel', 140, 520, 'paytm'],
    ['AMAZON', 'Shopping', 299, 2600, 'gpay'],
    ['MYNTRA', 'Shopping', 799, 2100, 'phonepe'],
    ['AIRTEL PREPAID', 'Bills & Utilities', 299, 299, 'phonepe'],
    ['APOLLO PHARMACY', 'Health', 120, 900, 'gpay'],
    ['CHAI POINT', 'Food & Dining', 60, 180, 'paytm'],
    ['PVR CINEMAS', 'Entertainment', 350, 900, 'paytm'],
  ];
  const startKey = addDaysToKey(today, -58);
  for (let i = 0; i < 32; i++) {
    const offset = Math.floor(rand() * 59);
    const key = addDaysToKey(startKey, offset);
    const [name, category, lo, hi, app] =
      merchants[Math.floor(rand() * merchants.length)];
    const amount = Math.round(lo + rand() * (hi - lo));
    const hh = 9 + Math.floor(rand() * 13);
    const [y, m, d] = key.split('-').map(Number);
    const at = istToUtcISO(y, m, d, hh, Math.floor(rand() * 60));
    if (at > iso) {
      continue;
    }
    add({
      at,
      amount,
      direction: 'out',
      kind: 'purchase',
      app,
      counterparty: name,
      category,
    });
  }
  // a couple of cash spends

  const daysAgo = (n: number, hh: number, mm = 0) => {
    const [y, m, d] = addDaysToKey(today, -n).split('-').map(Number);
    return istToUtcISO(y, m, d, hh, mm);
  };

  add({
    at: daysAgo(3, 11),
    amount: 240,
    direction: 'out',
    kind: 'expense',
    app: 'cash',
    counterparty: 'Vegetable vendor',
    category: 'Groceries',
    note: 'Sabzi',
    source: 'manual',
    reference: null,
  });
  add({
    at: daysAgo(12, 8),
    amount: 150,
    direction: 'out',
    kind: 'expense',
    app: 'cash',
    counterparty: 'Auto rickshaw',
    category: 'Travel',
    source: 'manual',
    reference: null,
  });

  // -------- People beyond Sagar K --------
  add({
    at: daysAgo(20, 21),
    amount: 1200,
    direction: 'out',
    kind: 'shared_expense',
    app: 'gpay',
    person: sagarM,
    category: 'Entertainment',
    note: 'Movie tickets',
  });
  add({
    at: daysAgo(19, 10),
    amount: 600,
    direction: 'in',
    kind: 'repayment_received',
    app: 'paytm',
    person: sagarM,
    note: 'His share of tickets',
  });
  add({
    at: daysAgo(40, 13),
    amount: 3000,
    direction: 'in',
    kind: 'loan_taken',
    app: 'gpay',
    person: priya,
    note: 'Borrowed for laptop repair',
  });
  add({
    at: daysAgo(15, 19),
    amount: 1000,
    direction: 'out',
    kind: 'repayment_made',
    app: 'gpay',
    person: priya,
    note: 'Paid back part',
  });
  add({
    at: daysAgo(8, 12),
    amount: 850,
    direction: 'out',
    kind: 'shared_expense',
    app: 'phonepe',
    person: priya,
    category: 'Food & Dining',
    note: 'Lunch',
  });
  add({
    at: daysAgo(10, 20),
    amount: 1450,
    direction: 'out',
    kind: 'shared_expense',
    app: 'phonepe',
    person: ravi,
    category: 'Bills & Utilities',
    note: 'Electricity bill — my half',
  });
  add({
    at: daysAgo(4, 9),
    amount: 640,
    direction: 'in',
    kind: 'repayment_received',
    app: 'phonepe',
    person: ravi,
    note: 'WiFi share',
  });
  add({
    at: daysAgo(25, 11),
    amount: 10000,
    direction: 'in',
    kind: 'gift_received',
    app: 'bank',
    person: amma,
    category: 'Gifts',
    note: 'Diwali',
  });
  add({
    at: daysAgo(6, 18),
    amount: 4000,
    direction: 'out',
    kind: 'loan_given',
    app: 'gpay',
    person: kiran,
    note: 'Kiran — till salary',
  });

  // -------- Items that need review --------
  add({
    at: daysAgo(2, 13, 4),
    amount: 250,
    direction: 'out',
    kind: 'unclassified',
    app: 'phonepe',
    counterparty: 'Q482910375@ybl',
    needs_review: true,
  });
  add({
    at: daysAgo(5, 17, 22),
    amount: 1100,
    direction: 'out',
    kind: 'unclassified',
    app: 'gpay',
    counterparty: 'MR RAJESH KUMAR',
    needs_review: true,
  });
  add({
    at: daysAgo(1, 8, 45),
    amount: 80,
    direction: 'out',
    kind: 'unclassified',
    app: 'paytm',
    counterparty: 'paytmqr2810@paytm',
    needs_review: true,
  });
  add({
    at: daysAgo(3, 22, 10),
    amount: 300,
    direction: 'out',
    kind: 'unclassified',
    app: 'phonepe',
    counterparty: 'SAGAR',
    needs_review: true,
  });
  // possible duplicate: notification + bank SMS for the same Swiggy order
  const dupRef = null;
  add({
    at: daysAgo(1, 20, 31),
    amount: 456,
    direction: 'out',
    kind: 'purchase',
    app: 'phonepe',
    counterparty: 'SWIGGY',
    category: 'Food & Dining',
    needs_review: true,
    reference: dupRef,
  });
  add({
    at: daysAgo(1, 20, 34),
    amount: 456,
    direction: 'out',
    kind: 'purchase',
    app: 'bank',
    counterparty: 'SWIGGY',
    category: 'Food & Dining',
    source: 'sms',
    needs_review: true,
    reference: dupRef,
  });
  // pending too long
  add({
    at: daysAgo(5, 11, 0),
    amount: 1999,
    direction: 'out',
    kind: 'expense',
    app: 'phonepe',
    counterparty: 'BESCOM ELECTRICITY',
    category: 'Bills & Utilities',
    status: 'pending',
    note: 'Electricity bill',
  });
  // failed payment (does not count)
  add({
    at: daysAgo(9, 15, 0),
    amount: 2200,
    direction: 'out',
    kind: 'purchase',
    app: 'gpay',
    counterparty: 'FLIPKART',
    category: 'Shopping',
    status: 'failed',
  });
  // refund flows
  const returned = add({
    at: daysAgo(14, 16, 0),
    amount: 2499,
    direction: 'out',
    kind: 'purchase',
    app: 'gpay',
    counterparty: 'AMAZON',
    category: 'Shopping',
    note: 'Headphones — returned',
  });
  const shoes = add({
    at: daysAgo(30, 12, 0),
    amount: 1799,
    direction: 'out',
    kind: 'purchase',
    app: 'phonepe',
    counterparty: 'MYNTRA',
    category: 'Shopping',
    note: 'Shoes — size exchange',
  });
  const shoesRefund = add({
    at: daysAgo(24, 12, 0),
    amount: 1799,
    direction: 'in',
    kind: 'refund',
    app: 'phonepe',
    counterparty: 'MYNTRA',
    category: 'Shopping',
    note: 'Refund',
  });
  // self transfer
  add({
    at: daysAgo(11, 9, 0),
    amount: 20000,
    direction: 'out',
    kind: 'self_transfer',
    app: 'bank',
    counterparty: 'Own account XX1093',
    category: 'Transfers',
    source: 'sms',
    account: 'HDFC Savings',
  });

  // -------- Habits & subscriptions with longer history (insights demo: leaks, auto-detection) --------
  for (let n = 2; n <= 58; n += 4) {
    add({
      at: daysAgo(n, 16, 30),
      amount: 110 + ((n * 7) % 40),
      direction: 'out',
      kind: 'purchase',
      app: 'paytm',
      counterparty: 'CHAI POINT',
      category: 'Food & Dining',
    });
  }
  // an uncategorised payment to a payee the user has categorised before (C05 suggestion demo)
  add({
    at: daysAgo(1, 13, 10),
    amount: 389,
    direction: 'out',
    kind: 'unclassified',
    app: 'gpay',
    counterparty: 'SWIGGY',
    needs_review: true,
  });
  for (let back = 1; back <= 5; back++) {
    const d = new Date(
      Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - back, 14),
    );
    add({
      at: istToUtcISO(d.getUTCFullYear(), d.getUTCMonth() + 1, 14, 6, 0),
      amount: 119,
      direction: 'out',
      kind: 'expense',
      app: 'bank',
      counterparty: 'SPOTIFY INDIA',
      category: 'Entertainment',
      source: 'sms',
      account: 'ICICI Amazon Pay Card',
    });
    add({
      at: istToUtcISO(d.getUTCFullYear(), d.getUTCMonth() + 1, 3, 7, 30),
      amount: 1499,
      direction: 'out',
      kind: 'expense',
      app: 'gpay',
      counterparty: 'CULTFIT',
      category: 'Health',
    });
  }

  const ago = (days: number) =>
    new Date(now.getTime() - days * 86400000).toISOString();
  const db: MockDb = {
    now: nowFn,
    me: {
      user_id: 'demo-user',
      email: 'demo@moneytrack.app',
      profile: {
        locale: 'en-IN',
        timezone: 'Asia/Kolkata',
        display_name: 'Arjun',
        preferences: {},
      },
    },
    accounts,
    categories,
    persons,
    transactions,
    obligations: [],
    allocations: [],
    budgets: [
      {
        id: uuid(),
        name: 'Monthly spending',
        period: 'monthly',
        category_id: null,
        limit_paise: 4500000,
        alert_percent: 80,
        created_at: iso,
      },
      {
        id: uuid(),
        name: 'Food & Dining',
        period: 'monthly',
        category_id: cat('Food & Dining').id,
        limit_paise: 800000,
        alert_percent: 80,
        created_at: iso,
      },
      {
        id: uuid(),
        name: 'Shopping',
        period: 'monthly',
        category_id: cat('Shopping').id,
        limit_paise: 500000,
        alert_percent: 75,
        created_at: iso,
      },
      {
        id: uuid(),
        name: 'Fuel',
        period: 'monthly',
        category_id: cat('Fuel').id,
        limit_paise: 300000,
        alert_percent: 90,
        created_at: iso,
      },
    ],
    goals: [
      {
        id: uuid(),
        name: 'Emergency fund',
        target_paise: 30000000,
        saved_paise: 11200000,
        target_date: `${ist.getUTCFullYear() + 1}-06-30`,
        created_at: ago(200),
      },
      {
        id: uuid(),
        name: 'Goa trip',
        target_paise: 4000000,
        saved_paise: 2650000,
        target_date: `${ist.getUTCFullYear() + 1}-02-14`,
        created_at: ago(90),
      },
      {
        id: uuid(),
        name: 'New laptop',
        target_paise: 9000000,
        saved_paise: 1500000,
        target_date: null,
        created_at: ago(30),
      },
    ],
    recurring: [],
    refunds: [
      {
        id: uuid(),
        original_transaction_id: returned.id,
        expected_paise: 249900,
        matched_transaction_id: null,
        state: 'expected',
        note: 'Amazon return picked up',
      },
      {
        id: uuid(),
        original_transaction_id: shoes.id,
        expected_paise: 179900,
        matched_transaction_id: shoesRefund.id,
        state: 'received',
        note: 'Myntra exchange',
      },
    ],
    imports: [],
    consents: [
      {
        scope: 'notification_capture',
        granted: false,
        version: '1',
        created_at: iso,
      },
    ],
    lastSyncAt: new Date(now.getTime() - 12 * 60000).toISOString(),
    eventKeys: {},
  };

  const nextMonthly = (day: number) => {
    const key = `${today.slice(0, 7)}-${day < 10 ? '0' : ''}${day}`;
    if (key >= today) {
      return key;
    }
    const d = new Date(
      Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, day),
    );
    return d.toISOString().slice(0, 10);
  };
  db.recurring = [
    {
      id: uuid(),
      name: 'Netflix',
      amount_paise: 64900,
      cadence: 'monthly',
      next_due: nextMonthly(6),
      category_id: cat('Entertainment').id,
      active: true,
    },
    {
      id: uuid(),
      name: 'Rent share (Ravi)',
      amount_paise: 900000,
      cadence: 'monthly',
      next_due: nextMonthly(2),
      category_id: cat('Rent').id,
      active: true,
    },
    {
      id: uuid(),
      name: 'Bike EMI',
      amount_paise: 420000,
      cadence: 'monthly',
      next_due: nextMonthly(5),
      category_id: cat('EMI & Loans').id,
      active: true,
    },
    {
      id: uuid(),
      name: 'Airtel postpaid',
      amount_paise: 59900,
      cadence: 'monthly',
      next_due: nextMonthly(28),
      category_id: cat('Bills & Utilities').id,
      active: true,
    },
    {
      id: uuid(),
      name: 'Car insurance',
      amount_paise: 1240000,
      cadence: 'yearly',
      next_due: `${ist.getUTCFullYear() + 1}-03-18`,
      category_id: cat('Other').id,
      active: true,
    },
  ];

  rebuildDerived(db);
  // give the Kiran loan a due date and the Priya loan a due date this month
  db.obligations.forEach(o => {
    if (o.person_name === 'Kiran') {
      o.due_date = addDaysToKey(today, 20);
    }
    if (o.person_name === 'Priya') {
      o.due_date = `${today.slice(0, 7)}-28`;
    }
    if (o.person_name === 'Sagar K') {
      o.due_date = addDaysToKey(today, 9);
    }
  });
  seedCaptureSample(db, now);
  return db;
}
