/**
 * Demo-mode (in-memory) bank SMS capture: accounts found from SMS, messages we could not
 * fully read, and "these are different" for joined payments. SAMPLE data only.
 */
import type { CaptureApi } from '../captureTypes';
import { ApiError } from '../client';
import type {
  Account,
  EventIn,
  Transaction,
  TxnSourceInfo,
  UnsureEvent,
  UUID,
} from '../types';
import { uuid } from '../../utils/id';
import type { MockDb } from './db';
import { rebuildDerived } from './rules';

type Respond = <T>(fn: () => T) => Promise<T>;

const BANK_NAMES: Record<string, string> = {
  UNION: 'Union Bank of India',
  SBI: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICICI: 'ICICI Bank',
  AXIS: 'Axis Bank',
  CANARA: 'Canara Bank',
  BOB: 'Bank of Baroda',
  KOTAK: 'Kotak Mahindra Bank',
  PNB: 'Punjab National Bank',
  IDFC: 'IDFC FIRST Bank',
  FEDERAL: 'Federal Bank',
  YES: 'Yes Bank',
  INDUSIND: 'IndusInd Bank',
};

export const bankNameFor = (code: string | null | undefined): string | null =>
  code ? BANK_NAMES[code.toUpperCase()] ?? code : null;

const notFound = (what: string) =>
  new ApiError('not_found', `${what} not found`, 404);

/** Accounts as the API shows them (missing state = confirmed). */
export const isConfirmed = (a: Account) =>
  (a.confirmation_state ?? 'confirmed') === 'confirmed';

export function allAccounts(db: MockDb): Account[] {
  return [...db.accounts, ...(db.detectedAccounts ?? [])];
}

/** Find the account for a bank SMS (bank + last digits). Ambiguous -> null. */
function matchAccount(db: MockDb, bank: string, suffix: string) {
  const hits = allAccounts(db).filter(
    a =>
      (a.bank_code ?? '').toUpperCase() === bank.toUpperCase() &&
      (a.masked_suffix ?? '') === suffix,
  );
  return hits.length === 1 ? hits[0] : hits.length > 1 ? 'ambiguous' : null;
}

/**
 * Called by the mock /events/batch for each new event. Returns:
 * - { unsure: true } when the direction is unknown (kept for a look, no payment made)
 * - { account, newAccount } with the account to put the payment on (or null)
 * - { skip: true } when the account is "not mine" or tracking is off
 */
export function routeEvent(
  db: MockDb,
  e: EventIn,
  nowIso: string,
): {
  unsure?: boolean;
  skip?: boolean;
  accountId: UUID | null;
  newAccount: boolean;
} {
  if (e.review_only && e.amount_paise == null) {
    // an alert about a payment with no amount: a review item only (a notification on the server), never a transaction
    return { unsure: true, accountId: null, newAccount: false };
  }
  if (e.direction === 'unknown') {
    db.unsureEvents = db.unsureEvents ?? [];
    db.unsureEvents.push({
      id: uuid(),
      occurred_at: e.occurred_at,
      amount_paise: e.amount_paise ?? 0,
      bank_name: e.bank_name ?? bankNameFor(e.bank_code),
      account_suffix: e.account_suffix ?? null,
      counterparty_raw: e.counterparty_raw ?? null,
      reference: e.reference ?? null,
      sender_header: e.sender_header ?? null,
      created_at: nowIso,
    });
    return { unsure: true, accountId: null, newAccount: false };
  }
  if (!e.bank_code || !e.account_suffix) {
    return { accountId: null, newAccount: false };
  }
  const hit = matchAccount(db, e.bank_code, e.account_suffix);
  if (hit === 'ambiguous') {
    return { accountId: null, newAccount: false };
  }
  if (hit) {
    if (
      hit.confirmation_state === 'rejected' ||
      hit.tracking_enabled === false
    ) {
      return { skip: true, accountId: null, newAccount: false };
    }
    if (e.balance_paise !== undefined && e.balance_paise !== null) {
      hit.reported_balance_paise = e.balance_paise;
      hit.reported_balance_at = e.occurred_at;
    }
    hit.last_txn_at = e.occurred_at;
    return {
      accountId: isConfirmed(hit) ? hit.id : null,
      newAccount: false,
    };
  }
  const bankName = e.bank_name ?? bankNameFor(e.bank_code);
  const a: Account = {
    id: uuid(),
    type: 'bank',
    label: `${bankName ?? e.bank_code} ••${e.account_suffix}`,
    masked_number: `XX${e.account_suffix}`,
    currency: 'INR',
    opening_balance_paise: 0,
    created_at: nowIso,
    bank_code: e.bank_code,
    bank_name: bankName,
    masked_suffix: e.account_suffix,
    nickname: null,
    tracking_enabled: true,
    last_txn_at: e.occurred_at,
    reported_balance_paise: e.balance_paise ?? null,
    reported_balance_at: e.balance_paise != null ? e.occurred_at : null,
    confirmation_state: 'pending',
    prompt_state: 'new',
    source_device: e.device ?? null,
    detected_at: nowIso,
  };
  db.detectedAccounts = db.detectedAccounts ?? [];
  db.detectedAccounts.push(a);
  return { accountId: null, newAccount: true };
}

export function createMockCapture(
  db: MockDb,
  now: () => Date,
  respond: Respond,
): CaptureApi {
  const findTx = (id: UUID): Transaction => {
    const t = db.transactions.find(x => x.id === id);
    if (!t) {
      throw notFound('Transaction');
    }
    return t;
  };
  const takeUnsure = (id: UUID): UnsureEvent => {
    const list = db.unsureEvents ?? [];
    const ev = list.find(x => x.id === id);
    if (!ev) {
      throw notFound('Message');
    }
    db.unsureEvents = list.filter(x => x.id !== id);
    return ev;
  };
  return {
    listDetectedAccounts: () =>
      respond(() =>
        (db.detectedAccounts ?? []).filter(
          a => a.confirmation_state === 'pending' && a.prompt_state === 'new',
        ),
      ),
    decideAccount: (id, decision, nickname) =>
      respond(() => {
        const detected = db.detectedAccounts ?? [];
        const a =
          detected.find(x => x.id === id) ?? db.accounts.find(x => x.id === id);
        if (!a) {
          throw notFound('Account');
        }
        if (decision === 'confirm') {
          a.confirmation_state = 'confirmed';
          a.prompt_state = null;
          if (nickname?.trim()) {
            a.nickname = nickname.trim();
          }
          if (detected.includes(a)) {
            db.detectedAccounts = detected.filter(x => x.id !== id);
            db.accounts.push(a);
          }
          // Payments already seen from this account now belong to it.
          db.transactions.forEach(t => {
            if (
              !t.account_id &&
              t.sources?.some(s => s.sender_header && a.masked_suffix) &&
              (t.source_memo ?? '').includes(`••${a.masked_suffix}`)
            ) {
              t.account_id = a.id;
            }
          });
          rebuildDerived(db);
        } else if (decision === 'reject') {
          a.confirmation_state = 'rejected';
          a.prompt_state = null;
          if (!detected.includes(a)) {
            db.accounts = db.accounts.filter(x => x.id !== id);
            db.detectedAccounts = [...detected, a];
          }
        } else {
          a.prompt_state = 'later';
        }
        return a;
      }),
    listUnsureEvents: () => respond(() => db.unsureEvents ?? []),
    resolveUnsureEvent: (id, direction) =>
      respond(() => {
        const ev = takeUnsure(id);
        const ts = now().toISOString();
        const t: Transaction = {
          id: uuid(),
          account_id: null,
          person_id: null,
          person_name: null,
          amount_paise: ev.amount_paise,
          currency: 'INR',
          direction,
          kind: 'unclassified',
          status: 'success',
          occurred_at: ev.occurred_at,
          reference: ev.reference,
          counterparty_raw: ev.counterparty_raw,
          note: null,
          source_memo: ev.bank_name
            ? `${ev.bank_name}${
                ev.account_suffix ? ` ••${ev.account_suffix}` : ''
              }`
            : null,
          category_id: null,
          category_name: null,
          tags: [],
          source: 'sms',
          app_source: 'bank',
          needs_review: true,
          merged_into_id: null,
          splits: [],
          created_at: ts,
          updated_at: ts,
          sources: [
            {
              id: uuid(),
              source: 'sms',
              app_source: 'bank',
              reference: ev.reference,
              sender_header: ev.sender_header,
              package_name: null,
              created_at: ts,
            },
          ],
        };
        db.transactions.push(t);
        rebuildDerived(db);
        return t;
      }),
    ignoreUnsureEvent: id =>
      respond(() => {
        takeUnsure(id);
      }),
    splitTransactionSource: (txId, sourceId) =>
      respond(() => {
        const t = findTx(txId);
        const sources = t.sources ?? [];
        if (sources.length < 2) {
          throw new ApiError(
            'conflict',
            'Only one record — nothing to separate',
            409,
          );
        }
        const src = sources.find(s => s.id === sourceId);
        if (!src) {
          throw notFound('Source');
        }
        t.sources = sources.filter(s => s.id !== sourceId);
        const ts = now().toISOString();
        const created: Transaction = {
          ...t,
          id: uuid(),
          source: src.source,
          app_source: src.app_source,
          reference: src.reference,
          person_id: null,
          person_name: null,
          category_id: null,
          category_name: null,
          kind: 'unclassified',
          note: null,
          tags: [],
          splits: [],
          needs_review: true,
          merged_into_id: null,
          created_at: ts,
          updated_at: ts,
          sources: [src],
        };
        if (t.reference && t.reference === src.reference) {
          t.reference =
            t.sources.find(s => s.reference)?.reference ?? t.reference;
        }
        t.updated_at = ts;
        db.transactions.push(created);
        rebuildDerived(db);
        return { kept: t, created };
      }),
  };
}

/** Demo sample: bank details on seeded accounts, one found account, one unread message. */
export function seedCaptureSample(db: MockDb, now: Date): void {
  const iso = now.toISOString();
  const hoursAgo = (h: number) =>
    new Date(now.getTime() - h * 3600000).toISOString();
  const lastTxn = (id: UUID) =>
    db.transactions
      .filter(t => t.account_id === id && t.occurred_at <= iso)
      .map(t => t.occurred_at)
      .sort()
      .pop() ?? null;
  const bankInfo: Record<string, [string, string, number]> = {
    'HDFC Savings': ['HDFC', '4821', 8423150],
    'SBI Salary': ['SBI', '1093', 3120075],
  };
  db.accounts.forEach(a => {
    const info = bankInfo[a.label];
    a.confirmation_state = 'confirmed';
    a.tracking_enabled = true;
    a.nickname = a.nickname ?? null;
    if (info) {
      a.bank_code = info[0];
      a.bank_name = bankNameFor(info[0]);
      a.masked_suffix = info[1];
      a.reported_balance_paise = info[2];
      a.reported_balance_at = hoursAgo(info[0] === 'HDFC' ? 5 : 30);
      a.last_txn_at = lastTxn(a.id);
      a.source_device = 'motorola edge 60 fusion';
    }
  });
  db.detectedAccounts = [
    {
      id: uuid(),
      type: 'bank',
      label: 'Union Bank of India ••8266',
      masked_number: 'XX8266',
      currency: 'INR',
      opening_balance_paise: 0,
      created_at: hoursAgo(2),
      bank_code: 'UNION',
      bank_name: 'Union Bank of India',
      masked_suffix: '8266',
      nickname: null,
      tracking_enabled: true,
      last_txn_at: hoursAgo(2),
      reported_balance_paise: 123456,
      reported_balance_at: hoursAgo(2),
      confirmation_state: 'pending',
      prompt_state: 'new',
      source_device: 'motorola edge 60 fusion',
      detected_at: hoursAgo(2),
    },
  ];
  db.unsureEvents = [
    {
      id: uuid(),
      occurred_at: hoursAgo(26),
      amount_paise: 250000,
      bank_name: 'State Bank of India',
      account_suffix: '1093',
      counterparty_raw: null,
      reference: '434512889012',
      sender_header: 'VM-SBIUPI',
      created_at: hoursAgo(26),
    },
  ];
  // One payment seen twice: bank SMS + PhonePe alert, joined into one.
  const joined = db.transactions
    .filter(
      t =>
        t.app_source === 'phonepe' &&
        t.direction === 'out' &&
        t.reference &&
        t.occurred_at <= iso,
    )
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (joined) {
    const at = joined.occurred_at;
    const two: TxnSourceInfo[] = [
      {
        id: uuid(),
        source: 'notification',
        app_source: 'phonepe',
        reference: joined.reference,
        package_name: 'com.phonepe.app',
        sender_header: null,
        created_at: at,
      },
      {
        id: uuid(),
        source: 'sms',
        app_source: 'bank',
        reference: joined.reference,
        package_name: 'com.google.android.apps.messaging',
        sender_header: 'AD-HDFCBK',
        created_at: at,
      },
    ];
    joined.sources = two;
  }
}
