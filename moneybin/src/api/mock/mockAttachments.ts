/**
 * Demo-mode (in-memory) receipts & voice notes. Mirrors the backend rules: size/duration limits,
 * 200 MB quota, retention, owner-less signed links (the stored URI is returned), apply-receipt.
 */
import type {
  Attachment,
  AttachmentsApi,
  AttachmentUsage,
  ParsedReceipt,
} from '../attachmentTypes';
import { RETENTION_CHOICES, VOICE_MAX_MS } from '../attachmentTypes';
import { ApiError } from '../client';
import type { Transaction, UUID } from '../types';
import { istDayKey, toIST } from '../../utils/date';
import { uuid } from '../../utils/id';
import { formatPaise } from '../../utils/money';
import { parseReceipt } from '../../utils/receiptParse';
import type { MockDb } from './db';
import {
  DEMO_RECEIPT_PNG_A,
  DEMO_RECEIPT_PNG_B,
  DEMO_RECEIPT_TEXT_PARADISE,
  DEMO_VOICE_URI,
} from './mockMediaAssets';
import { rebuildDerived } from './rules';

type Respond = <T>(fn: () => T) => Promise<T>;

export interface MockAttachment extends Attachment {
  /** where the "file" lives (data: URI, file:// from the device, or demo://) */
  uri: string;
}

interface MediaState {
  items: MockAttachment[];
  retention: number | null;
}

const QUOTA = 200 * 1024 * 1024;
const LIMITS = {
  receipt_max_bytes: 2 * 1024 * 1024,
  voice_max_bytes: 1024 * 1024,
  voice_max_ms: VOICE_MAX_MS,
};
const IST_OFFSET_MS = 330 * 60000;
const states = new WeakMap<MockDb, MediaState>();

function addMonths(iso: string, months: number): string {
  const d = new Date(iso);
  const target = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1),
  );
  const dim = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), dim));
  target.setUTCHours(
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds(),
  );
  return target.toISOString();
}

const fakeSha = (s: string) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) % 4294967291;
  }
  return h.toString(16).padStart(8, '0').repeat(8);
};

/** Seeded files: a receipt + voice note on "Dinner at Paradise", a receipt on a recent fuel payment. */
function seed(db: MockDb): MockAttachment[] {
  const out: MockAttachment[] = [];
  const base = (
    kind: Attachment['kind'],
    t: Transaction,
    extra: Partial<MockAttachment>,
  ): MockAttachment => ({
    id: uuid(),
    transaction_id: t.id,
    kind,
    mime_type: kind === 'voice' ? 'audio/mp4' : 'image/png',
    size_bytes: kind === 'voice' ? 38_400 : 182_000,
    sha256: fakeSha(t.id + kind),
    ocr_json: null,
    transcript: null,
    duration_ms: null,
    retention_months: null,
    retention_until: null,
    created_at: t.occurred_at,
    uri: DEMO_RECEIPT_PNG_A,
    ...extra,
  });
  const dinner = db.transactions.find(t => t.note === 'Dinner at Paradise');
  if (dinner) {
    const text = DEMO_RECEIPT_TEXT_PARADISE.replace(
      '{date}',
      istDayKey(dinner.occurred_at).split('-').reverse().join('/'),
    );
    out.push(base('receipt', dinner, { ocr_json: parseReceipt(text) }));
    out.push(
      base('voice', dinner, {
        uri: DEMO_VOICE_URI,
        duration_ms: 7400,
        transcript: 'Dinner with Sagar at Paradise, he owes me half',
      }),
    );
  }
  const fuel = db.transactions
    .filter(t => t.counterparty_raw === 'INDIAN OIL PETROL PUMP')
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (fuel) {
    out.push(
      base('receipt', fuel, {
        uri: DEMO_RECEIPT_PNG_B,
        size_bytes: 141_000,
        ocr_json: {
          total_paise: fuel.amount_paise,
          date: istDayKey(fuel.occurred_at),
          merchant: 'INDIAN OIL',
          gstin: null,
          items: [],
          confidence: { total: 0.92, date: 0.9, merchant: 0.6, items: 0 },
        },
      }),
    );
  }
  return out;
}

export function mediaState(db: MockDb): MediaState {
  let s = states.get(db);
  if (!s) {
    s = { items: seed(db), retention: null };
    states.set(db, s);
  }
  return s;
}

const strip = ({ uri: _uri, ...a }: MockAttachment): Attachment => a;

export function createMockAttachments(
  db: MockDb,
  now: () => Date,
  respond: Respond,
): AttachmentsApi {
  const st = () => {
    const s = mediaState(db);
    const t = now().toISOString();
    s.items = s.items.filter(a => !a.retention_until || a.retention_until > t);
    return s;
  };
  const find = (id: UUID) => {
    const a = st().items.find(x => x.id === id);
    if (!a) {
      throw new ApiError('not_found', 'attachment not found', 404);
    }
    return a;
  };
  const findTx = (id: UUID) => {
    const t = db.transactions.find(x => x.id === id);
    if (!t) {
      throw new ApiError('not_found', 'transaction not found', 404);
    }
    return t;
  };
  const used = () => st().items.reduce((s, a) => s + a.size_bytes, 0);
  const setRetention = (a: MockAttachment, months: number | null) => {
    a.retention_months = months;
    a.retention_until = months ? addMonths(a.created_at, months) : null;
  };
  const checkRetention = (m: number | null | undefined) => {
    if (m === null || m === undefined || m === 0) {
      return null;
    }
    if (!(RETENTION_CHOICES as readonly number[]).includes(m)) {
      throw new ApiError(
        'validation_error',
        'retention_months must be 3, 6, 12, 24 or null',
        422,
      );
    }
    return m;
  };

  return {
    uploadAttachment: body =>
      respond(() => {
        const size =
          body.size_bytes ?? (body.kind === 'voice' ? 40_000 : 160_000);
        const limit =
          body.kind === 'voice'
            ? LIMITS.voice_max_bytes
            : LIMITS.receipt_max_bytes;
        if (size > limit) {
          throw new ApiError('file_too_large', 'file is too large', 413, {
            max_bytes: limit,
          });
        }
        if (body.kind === 'voice') {
          const d = body.duration_ms;
          if (d === null || d === undefined) {
            throw new ApiError(
              'validation_error',
              'duration_ms is required for a voice note',
              422,
            );
          }
          if (d > VOICE_MAX_MS + 1500) {
            throw new ApiError(
              'validation_error',
              'voice notes can be at most 60 seconds',
              422,
            );
          }
        }
        if (body.transaction_id) {
          findTx(body.transaction_id);
        }
        if (used() + size > QUOTA) {
          throw new ApiError(
            'quota_exceeded',
            'your receipts & voice notes storage is full',
            413,
            { used_bytes: used(), quota_bytes: QUOTA, incoming_bytes: size },
          );
        }
        const created = now().toISOString();
        const a: MockAttachment = {
          id: uuid(),
          transaction_id: body.transaction_id ?? null,
          kind: body.kind,
          mime_type: body.kind === 'voice' ? 'audio/mp4' : body.mime_type,
          size_bytes: size,
          sha256: fakeSha(body.uri + created),
          ocr_json: body.kind === 'receipt' ? body.ocr_json ?? null : null,
          transcript:
            body.kind === 'voice' ? body.transcript?.trim() || null : null,
          duration_ms:
            body.kind === 'voice'
              ? Math.min(body.duration_ms ?? 0, VOICE_MAX_MS)
              : null,
          retention_months: null,
          retention_until: null,
          created_at: created,
          uri: body.uri,
        };
        setRetention(a, st().retention);
        st().items.unshift(a);
        return strip(a);
      }),
    listAttachments: filter =>
      respond(() =>
        st()
          .items.filter(
            a =>
              (!filter?.transaction_id ||
                a.transaction_id === filter.transaction_id) &&
              (!filter?.kind || a.kind === filter.kind),
          )
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map(strip),
      ),
    getAttachment: id => respond(() => strip(find(id))),
    getAttachmentLink: id =>
      respond(() => {
        const a = find(id);
        return { url: a.uri, expires_in: 300, mime_type: a.mime_type };
      }),
    updateAttachment: (id, patch) =>
      respond(() => {
        const a = find(id);
        if (patch.transaction_id !== undefined) {
          if (patch.transaction_id) {
            findTx(patch.transaction_id);
          }
          a.transaction_id = patch.transaction_id;
        }
        if (patch.transcript !== undefined) {
          a.transcript = patch.transcript?.trim() || null;
        }
        if (patch.ocr_json !== undefined) {
          a.ocr_json = patch.ocr_json;
        }
        if (patch.retention_months !== undefined) {
          setRetention(a, checkRetention(patch.retention_months));
        }
        return strip(a);
      }),
    deleteAttachment: id =>
      respond(() => {
        find(id);
        const s = st();
        s.items = s.items.filter(a => a.id !== id);
      }),
    deleteAllAttachments: kind =>
      respond(() => {
        const s = st();
        const before = s.items.length;
        s.items = s.items.filter(a => kind && a.kind !== kind);
        return { deleted: before - s.items.length };
      }),
    getAttachmentUsage: () =>
      respond((): AttachmentUsage => {
        const s = st();
        const by_kind = {
          receipt: { count: 0, bytes: 0 },
          voice: { count: 0, bytes: 0 },
        };
        s.items.forEach(a => {
          by_kind[a.kind].count += 1;
          by_kind[a.kind].bytes += a.size_bytes;
        });
        return {
          used_bytes: used(),
          quota_bytes: QUOTA,
          count: s.items.length,
          by_kind,
          retention_months: s.retention,
          limits: LIMITS,
        };
      }),
    setAttachmentRetention: months =>
      respond(() => {
        const m = checkRetention(months);
        const s = st();
        s.retention = m;
        s.items.forEach(a => setRetention(a, m));
        const before = s.items.length;
        const left = st().items.length;
        return { retention_months: m, updated: before, deleted: before - left };
      }),
    applyReceipt: (txId, body) =>
      respond(() => {
        const t = findTx(txId);
        const a = find(body.attachment_id);
        if (a.kind !== 'receipt') {
          throw new ApiError('validation_error', 'attachment is not a receipt', 422);
        }
        if (a.transaction_id && a.transaction_id !== t.id) {
          throw new ApiError(
            'conflict',
            'this receipt is attached to a different transaction',
            409,
          );
        }
        const ocr: Partial<ParsedReceipt> = a.ocr_json ?? {};
        let amount = t.amount_paise;
        if (body.use_amount) {
          const v = body.amount_paise ?? ocr.total_paise;
          if (!v) {
            throw new ApiError(
              'validation_error',
              'the receipt has no total amount to use',
              422,
            );
          }
          amount = v;
        }
        if (body.items?.length) {
          const total = body.items.reduce((s, i) => s + i.amount_paise, 0);
          if (total !== amount) {
            throw new ApiError(
              'bad_request',
              `Items add up to ${formatPaise(total)}, not ${formatPaise(amount)}`,
              400,
              {
                amount_paise: amount,
                items_total_paise: total,
                difference_paise: amount - total,
              },
            );
          }
        } else if (amount !== t.amount_paise && t.splits.length) {
          throw new ApiError(
            'validation_error',
            'amount changed: update splits first (sum must equal amount)',
            422,
          );
        }
        t.amount_paise = amount;
        if (body.use_date) {
          const day = body.date ?? ocr.date;
          if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
            throw new ApiError(
              'validation_error',
              'the receipt has no valid date to use',
              422,
            );
          }
          const local = toIST(t.occurred_at);
          const [y, m, d] = day.split('-').map(Number);
          t.occurred_at = new Date(
            Date.UTC(
              y,
              m - 1,
              d,
              local.getUTCHours(),
              local.getUTCMinutes(),
              local.getUTCSeconds(),
            ) - IST_OFFSET_MS,
          ).toISOString();
        }
        if (body.use_merchant) {
          const merchant = (body.merchant ?? ocr.merchant ?? '').trim();
          if (!merchant) {
            throw new ApiError(
              'validation_error',
              'the receipt has no merchant name to use',
              422,
            );
          }
          if (!t.counterparty_raw?.trim()) {
            t.counterparty_raw = merchant;
          }
          if (!t.note?.trim()) {
            t.note = merchant;
          }
        }
        if (body.items?.length) {
          const fallback =
            t.category_id ??
            db.categories.find(c => c.name === 'Other')?.id ??
            db.categories[0]?.id;
          t.splits = body.items.map(i => ({
            id: uuid(),
            category_id: i.category_id ?? fallback,
            amount_paise: i.amount_paise,
            note: i.name.trim(),
          }));
        }
        a.transaction_id = t.id;
        t.updated_at = now().toISOString();
        rebuildDerived(db);
        return t;
      }),
  };
}
