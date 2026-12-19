/**
 * Demo-mode (in-memory) Smart Cart. Mirrors the backend rules: idempotent last-writer-wins upserts,
 * soft deletes, one cart per payment, duplicate check before recording a payment, price history on
 * completion, "your last price" product memory. Product lookups use a small offline demo catalogue
 * (never prices). Sample carts: one active, two completed (linked to seeded payments), one cancelled.
 */
import type {
  ApplyBill,
  Cart,
  CartItem,
  CartItemUpsert,
  CartsApi,
  MyProduct,
  PaymentCandidate,
  PricePoint,
  ProductLookup,
} from '../cartTypes';
import { ApiError } from '../client';
import type { Transaction, UUID } from '../types';
import { normalizeGtin } from '../../utils/barcode';
import {
  divHalfUp,
  line,
  totals,
  validateBillOffer,
  validateItem,
  CartMathError,
  type BillOffer,
} from '../../utils/cartMath';
import { billCheck } from '../../utils/billParse';
import { uuid } from '../../utils/id';
import type { MockDb } from './db';
import { rebuildDerived } from './rules';

type Respond = <T>(fn: () => T) => Promise<T>;

interface StoredItem
  extends Omit<
    CartItem,
    | 'priced'
    | 'line_total_paise'
    | 'tax_paise'
    | 'discount_applied_paise'
    | 'effective_price_source'
    | 'estimate'
    | 'offer_discount_paise'
    | 'offer_status'
    | 'savings_vs_mrp_paise'
  > {}
interface StoredCart
  extends Omit<Cart, 'totals' | 'items' | 'payment' | 'bill_difference_paise' | 'bill_check'> {
  items: StoredItem[];
}
interface History extends PricePoint {
  key: string;
  barcode: string | null;
}
interface CartState {
  carts: StoredCart[];
  products: Map<string, MyProduct>;
  history: History[];
}

const states = new WeakMap<MockDb, CartState>();

/** Offline demo catalogue (public-style metadata only — never a price). */
export const DEMO_CATALOGUE: Record<string, { name: string; brand: string; quantity: string }> = {
  '8901262150019': { name: 'Amul Butter', brand: 'Amul', quantity: '100 g' },
  '8901063010031': { name: 'Parle-G Gold Biscuits', brand: 'Parle', quantity: '1 kg' },
  '8904725001330': { name: 'Iodised Salt', brand: 'Tata', quantity: '1 kg' },
  '8901725020187': { name: 'Whole Wheat Atta', brand: 'Aashirvaad', quantity: '5 kg' },
  '8901030800030': { name: 'Detergent Powder', brand: 'Surf Excel', quantity: '1 kg' },
  '8901058171129': { name: '2-Minute Noodles', brand: 'Maggi', quantity: '280 g' },
};

const notFound = (what: string) => new ApiError('not_found', `${what} not found`, 404);
const invalid = (msg: string) => new ApiError('validation_error', msg, 422);
const conflict = (msg: string, details?: unknown) =>
  new ApiError('conflict', msg, 409, details);

const productKey = (barcode: string | null, name: string) =>
  barcode && barcode.trim()
    ? `b:${barcode.trim()}`
    : `n:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function itemOut(it: StoredItem): CartItem {
  const ln = line(it);
  return {
    ...clone(it),
    priced: ln.priced,
    line_total_paise: ln.line_total_paise,
    tax_paise: ln.tax_paise,
    discount_applied_paise: ln.discount_paise,
    effective_price_source: ln.price_source,
    estimate: ln.estimate,
    offer_discount_paise: ln.offer_discount_paise,
    offer_status: ln.offer_status,
    savings_vs_mrp_paise: ln.savings_vs_mrp_paise,
  };
}

export function createMockCarts(db: MockDb, now: () => Date, respond: Respond): CartsApi {
  const st = (): CartState => {
    let s = states.get(db);
    if (!s) {
      s = { carts: [], products: new Map(), history: [] };
      states.set(db, s);
      seed(db, s, now);
    }
    return s;
  };
  const find = (id: UUID) => {
    const c = st().carts.find(x => x.id === id);
    if (!c) {
      throw notFound('cart');
    }
    return c;
  };
  const txOf = (id: UUID | null) =>
    id ? db.transactions.find(t => t.id === id) ?? null : null;
  const out = (c: StoredCart, withItems = true, includeDeleted = false): Cart => {
    const t = totals(c.items, c.budget_paise, c.warn_percent, c.bill_offers);
    const tx = txOf(c.transaction_id);
    return {
      ...clone({ ...c, items: undefined }),
      estimated_total_paise: t.total_paise,
      item_count: t.line_count,
      totals: t,
      payment: tx
        ? {
            transaction_id: tx.id,
            amount_paise: tx.amount_paise,
            occurred_at: tx.occurred_at,
            status: tx.status,
            label: tx.counterparty_raw ?? tx.note ?? tx.person_name,
          }
        : null,
      bill_difference_paise:
        c.bill_total_paise !== null ? c.bill_total_paise - t.total_paise : null,
      bill_check: billCheck(t, c.bill_total_paise),
      ...(withItems
        ? { items: c.items.filter(i => includeDeleted || !i.deleted).map(itemOut) }
        : {}),
    } as Cart;
  };
  const bump = (c: StoredCart) => {
    c.version += 1;
    c.updated_at = now().toISOString();
    const t = totals(c.items, c.budget_paise, c.warn_percent, c.bill_offers);
    c.estimated_total_paise = t.total_paise;
    c.item_count = t.line_count;
  };
  const remember = (it: StoredItem, store: string | null) => {
    if (it.deleted || it.barcode_format === 'qr') {
      return;
    }
    const s = st();
    const key = productKey(it.barcode, it.name);
    const prev = s.products.get(key);
    s.products.set(key, {
      key,
      barcode: it.barcode,
      name: it.name,
      brand: it.brand,
      unit: it.unit,
      last_price_paise: it.unit_price_paise ?? prev?.last_price_paise ?? null,
      last_mrp_paise: it.mrp_paise ?? prev?.last_mrp_paise ?? null,
      last_store: store ?? prev?.last_store ?? null,
      last_seen_at: now().toISOString(),
    });
  };
  const applyItem = (c: StoredCart, id: UUID, body: CartItemUpsert): StoredItem | null => {
    try {
      validateItem(body);
    } catch (e) {
      throw invalid(e instanceof CartMathError ? e.message : 'invalid item');
    }
    if (!body.name?.trim()) {
      throw invalid('name is required');
    }
    const other = st().carts.find(x => x.id !== c.id && x.items.some(i => i.id === id));
    if (other) {
      throw conflict('this item belongs to another cart');
    }
    const existing = c.items.find(i => i.id === id);
    if (existing && body.client_updated_at <= existing.client_updated_at) {
      return null;
    }
    if (c.status !== 'active') {
      throw conflict(`this cart is ${c.status}; its items can't change`);
    }
    const ts = now().toISOString();
    const it: StoredItem = {
      id,
      cart_id: c.id,
      position: body.position,
      barcode: body.barcode?.trim() || null,
      barcode_format: body.barcode?.trim() ? body.barcode_format ?? null : null,
      name: body.name.trim(),
      brand: body.brand?.trim() || null,
      unit: body.unit,
      qty_milli: body.qty_milli,
      unit_price_paise: body.unit_price_paise,
      mrp_paise: body.mrp_paise ?? null,
      discount_paise: body.discount_paise ?? null,
      discount_bps: body.discount_bps ?? null,
      tax_inclusive: body.tax_inclusive,
      gst_bps: body.gst_bps ?? 0,
      price_source: body.price_source ?? null,
      receipt_total_paise: body.receipt_total_paise ?? null,
      offer: body.offer ?? null,
      deleted: body.deleted,
      deleted_at: body.deleted ? existing?.deleted_at ?? ts : null,
      client_updated_at: body.client_updated_at,
      created_at: existing?.created_at ?? ts,
      updated_at: ts,
    };
    if (existing) {
      Object.assign(existing, it);
    } else {
      c.items.push(it);
    }
    remember(it, c.store_name);
    return existing ?? it;
  };
  /** Same rules as POST /v1/carts/{id}/apply-bill (never creates a payment). */
  const applyBillTo = (c: StoredCart, body: ApplyBill) => {
    if (c.status === 'cancelled') {
      throw conflict('this cart was cancelled; resume it first');
    }
    const live = c.items.filter(i => !i.deleted);
    const byId = new Map(live.map(i => [i.id, i]));
    for (const b of body.items) {
      if (b.cart_item_id && !byId.has(b.cart_item_id)) {
        throw notFound('cart item');
      }
    }
    const taken = new Set(body.items.map(b => b.cart_item_id).filter(Boolean));
    const rest = body.items.filter(b => !b.cart_item_id && !(b.id && byId.has(b.id)));
    const cmp = compareBill(
      live.filter(i => !taken.has(i.id)).map(i => ({ id: i.id, name: i.name, line_total_paise: 0 })),
      rest.map(b => ({ name: b.name, amount_paise: b.amount_paise })),
    );
    const nameMatch = new Map<number, string>();
    const used = new Set<number>();
    for (const m of cmp.matched) {
      const k = rest.findIndex(
        (b, i) => !used.has(i) && b.name === m.bill_name && b.amount_paise === m.bill_paise,
      );
      used.add(k);
      nameMatch.set(k, m.cart_item_id);
    }
    const ts = now().toISOString();
    const stamp = body.client_updated_at > ts ? body.client_updated_at : ts;
    let matched = 0;
    let added = 0;
    const setReceipt = (it: StoredItem, b: ApplyBill['items'][number]) => {
      it.receipt_total_paise = b.amount_paise;
      if (b.mrp_paise != null && it.mrp_paise === null) {
        it.mrp_paise = b.mrp_paise;
      }
      it.client_updated_at = stamp;
      matched += 1;
    };
    for (const b of body.items) {
      if (b.cart_item_id) {
        setReceipt(byId.get(b.cart_item_id)!, b);
      } else if (b.id && byId.has(b.id)) {
        setReceipt(byId.get(b.id)!, b);
      }
    }
    rest.forEach((b, k) => {
      const m = nameMatch.get(k);
      if (m) {
        setReceipt(byId.get(m)!, b);
        return;
      }
      if (body.add_missing === false) {
        return;
      }
      const unit = b.unit ?? 'pc';
      const qty = b.qty_milli ?? 1000;
      if (unit === 'pc' && qty % 1000) {
        throw invalid('pieces must be whole numbers');
      }
      c.items.push({
        id: b.id ?? uuid(),
        cart_id: c.id,
        position: c.items.length,
        barcode: null,
        barcode_format: null,
        name: b.name.trim(),
        brand: null,
        unit,
        qty_milli: qty,
        unit_price_paise: b.unit_price_paise ?? null,
        mrp_paise: b.mrp_paise ?? null,
        discount_paise: null,
        discount_bps: null,
        tax_inclusive: true,
        gst_bps: 0,
        price_source: 'receipt',
        receipt_total_paise: b.amount_paise,
        offer: null,
        deleted: false,
        deleted_at: null,
        client_updated_at: stamp,
        created_at: ts,
        updated_at: ts,
      });
      added += 1;
    });
    c.bill_total_paise = body.bill_total_paise;
    c.bill_tax_paise = body.tax_paise ?? null;
    c.bill_discount_paise = body.discount_paise ?? null;
    c.bill_date = body.bill_date ?? null;
    c.bill_attachment_id = body.attachment_id ?? c.bill_attachment_id;
    if (body.store_name?.trim() && !c.store_name) {
      c.store_name = body.store_name.trim();
    }
    bump(c);
    if (c.status === 'completed') {
      recordHistory(c, c.completed_at ?? ts);
    }
    const o = out(c);
    return { cart: o, matched, added, bill_check: o.bill_check };
  };
  const linkedTo = (txId: UUID, exceptCart?: UUID) =>
    st().carts.find(c => c.transaction_id === txId && c.id !== exceptCart);
  const candidates = (
    c: StoredCart,
    target: number,
    start: number,
    end: number,
    tolerance: number,
    ref: number,
    includeLinked: boolean,
  ): PaymentCandidate[] =>
    db.transactions
      .filter(
        t =>
          t.direction === 'out' &&
          (t.status === 'success' || t.status === 'pending') &&
          !t.merged_into_id &&
          Date.parse(t.occurred_at) >= start &&
          Date.parse(t.occurred_at) <= end &&
          (target <= 0 || Math.abs(t.amount_paise - target) <= tolerance) &&
          (includeLinked || !linkedTo(t.id, c.id)),
      )
      .map(t => {
        const diff = t.amount_paise - target;
        const minutes = Math.abs(Date.parse(t.occurred_at) - ref) / 60000;
        const score =
          (target ? 70 * Math.max(0, 1 - Math.abs(diff) / Math.max(target, 1) / 0.15) : 35) +
          30 * Math.max(0, 1 - minutes / 720);
        return {
          transaction_id: t.id,
          amount_paise: t.amount_paise,
          amount_diff_paise: diff,
          occurred_at: t.occurred_at,
          status: t.status,
          source: t.source,
          app_source: t.app_source,
          label: t.counterparty_raw ?? t.note ?? t.person_name,
          has_receipt: false,
          linked_cart_id: linkedTo(t.id, c.id)?.id ?? null,
          score: Math.round(score),
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  const checkLinkable = (c: StoredCart, txId: UUID): Transaction => {
    const tx = txOf(txId);
    if (!tx) {
      throw notFound('transaction');
    }
    if (tx.direction !== 'out') {
      throw invalid('only money you paid (out) can settle a cart');
    }
    if (tx.status === 'failed' || tx.status === 'reversed') {
      throw invalid(`a ${tx.status} payment can't settle a cart`);
    }
    if (linkedTo(tx.id, c.id)) {
      throw conflict('this payment is already linked to another cart');
    }
    return tx;
  };
  const recordHistory = (c: StoredCart, at: string) => {
    const s = st();
    s.history = s.history.filter(h => h.cart_id !== c.id);
    for (const it of c.items) {
      const price =
        it.receipt_total_paise !== null
          ? divHalfUp(it.receipt_total_paise * 1000, it.qty_milli)
          : it.price_source === 'mrp_scan'
            ? null
            : it.unit_price_paise;
      if (it.deleted || price === null || it.barcode_format === 'qr') {
        continue;
      }
      s.history.push({
        key: productKey(it.barcode, it.name),
        barcode: it.barcode,
        name: it.name,
        unit: it.unit,
        qty_milli: it.qty_milli,
        unit_price_paise: price,
        store_name: c.store_name,
        observed_at: at,
        cart_id: c.id,
      });
      remember(it, c.store_name);
    }
  };

  return {
    listCarts: filter =>
      respond(() => {
        const all = st()
          .carts.filter(c => !filter?.status || c.status === filter.status)
          .sort((a, b) => b.started_at.localeCompare(a.started_at));
        const off = filter?.offset ?? 0;
        const lim = filter?.limit ?? 50;
        return { items: all.slice(off, off + lim).map(c => out(c, false)), total: all.length };
      }),
    getCart: (id, opts) => respond(() => out(find(id), true, !!opts?.include_deleted)),
    putCart: (id, body) =>
      respond(() => {
        const s = st();
        let c = s.carts.find(x => x.id === id);
        const created = !c;
        let changed = false;
        const ts = now().toISOString();
        if (!c) {
          if (body.status === 'cancelled') {
            throw invalid('a new cart starts active');
          }
          c = {
            id,
            store_name: null,
            currency: 'INR',
            budget_paise: null,
            warn_percent: 80,
            status: 'active',
            note: null,
            started_at: body.started_at ?? ts,
            completed_at: null,
            cancelled_at: null,
            estimated_total_paise: 0,
            item_count: 0,
            transaction_id: null,
            bill_total_paise: null,
            bill_attachment_id: null,
            entry_mode: null,
            bill_offers: [],
            bill_date: null,
            bill_tax_paise: null,
            bill_discount_paise: null,
            client_updated_at: body.client_updated_at,
            version: 0,
            created_at: ts,
            updated_at: ts,
            items: [],
          };
          s.carts.push(c);
        }
        if (created || body.client_updated_at > c.client_updated_at) {
          if (c.status === 'completed') {
            throw conflict('this cart is completed and can’t change');
          }
          if (body.budget_paise !== undefined && body.budget_paise !== null && body.budget_paise <= 0) {
            throw invalid('budget must be positive');
          }
          c.store_name = body.store_name?.trim() || null;
          c.currency = body.currency ?? 'INR';
          c.budget_paise = body.budget_paise ?? null;
          c.warn_percent = body.warn_percent ?? 80;
          c.note = body.note?.trim() || null;
          if (body.entry_mode) {
            c.entry_mode = body.entry_mode;
          }
          if (body.bill_offers) {
            try {
              body.bill_offers.forEach(validateBillOffer);
            } catch (e) {
              throw invalid(e instanceof CartMathError ? e.message : 'invalid offer');
            }
            c.bill_offers = clone(body.bill_offers);
          }
          if (body.started_at) {
            c.started_at = body.started_at;
          }
          if (body.status === 'cancelled' && c.status === 'active') {
            c.status = 'cancelled';
            c.cancelled_at = ts;
          } else if (body.status === 'active' && c.status === 'cancelled') {
            c.status = 'active';
            c.cancelled_at = null;
          }
          c.client_updated_at = body.client_updated_at;
          changed = true;
        }
        for (const it of body.items ?? []) {
          if (applyItem(c, it.id, it)) {
            changed = true;
          }
        }
        if (changed) {
          bump(c);
        }
        return out(c);
      }),
    deleteCart: id =>
      respond(() => {
        const s = st();
        find(id);
        s.carts = s.carts.filter(c => c.id !== id);
        s.history = s.history.filter(h => h.cart_id !== id);
      }),
    putCartItem: (cartId, itemId, body) =>
      respond(() => {
        const c = find(cartId);
        const it = applyItem(c, itemId, body);
        if (it) {
          bump(c);
        }
        const cur = c.items.find(i => i.id === itemId);
        return { item: cur ? itemOut(cur) : null, cart: out(c, false), applied: !!it };
      }),
    cancelCart: id =>
      respond(() => {
        const c = find(id);
        if (c.status === 'completed') {
          throw conflict('a completed cart can’t be cancelled');
        }
        if (c.status === 'active') {
          c.status = 'cancelled';
          c.cancelled_at = now().toISOString();
          bump(c);
        }
        return out(c);
      }),
    resumeCart: id =>
      respond(() => {
        const c = find(id);
        if (c.status === 'completed') {
          throw conflict('a completed cart can’t be resumed');
        }
        c.status = 'active';
        c.cancelled_at = null;
        bump(c);
        return out(c);
      }),
    getPaymentCandidates: (id, amount) =>
      respond(() => {
        const c = find(id);
        const target = amount ?? totals(c.items, null, 80, c.bill_offers).total_paise;
        const endRef = Date.parse(c.completed_at ?? now().toISOString());
        const tolerance = Math.max(5000, Math.floor((target * 15) / 100));
        return {
          target_paise: target,
          items: candidates(
            c,
            target,
            Date.parse(c.started_at) - 2 * 3600e3,
            Math.max(endRef, Date.parse(c.started_at)) + 12 * 3600e3,
            tolerance,
            endRef,
            false,
          ),
        };
      }),
    completeCart: (id, body) =>
      respond(() => {
        const c = find(id);
        if (c.status === 'completed') {
          const tx = txOf(c.transaction_id);
          const same =
            (body.mode === 'link' && body.transaction_id === c.transaction_id) ||
            (body.mode === 'none' && !c.transaction_id) ||
            (body.mode === 'record' && !!body.client_id && tx?.client_id === body.client_id);
          if (same) {
            return out(c);
          }
          throw conflict('this cart is already completed');
        }
        if (c.status === 'cancelled') {
          throw conflict('resume this cart before completing it');
        }
        const live = c.items.filter(i => !i.deleted);
        if (!live.length) {
          throw invalid('add at least one item before finishing');
        }
        const ts = now().toISOString();
        let tx: Transaction | null = null;
        if (body.mode === 'link') {
          tx = checkLinkable(c, body.transaction_id);
        } else if (body.mode === 'record') {
          if (!Number.isInteger(body.amount_paise) || body.amount_paise <= 0) {
            throw invalid('amount_paise (what you actually paid) is required');
          }
          const when = body.occurred_at ?? ts;
          const existing = body.client_id
            ? db.transactions.find(t => t.client_id === body.client_id)
            : undefined;
          if (existing) {
            tx = checkLinkable(c, existing.id);
          } else {
            if (!body.force) {
              const w = Date.parse(when);
              const dups = candidates(
                c,
                body.amount_paise,
                w - 12 * 3600e3,
                w + 12 * 3600e3,
                Math.max(100, Math.floor((body.amount_paise * 2) / 100)),
                w,
                true,
              ).slice(0, 5);
              if (dups.length) {
                throw new ApiError(
                  'conflict',
                  'a payment like this is already recorded; link it instead, or record anyway',
                  409,
                  { candidates: dups, code: 'possible_duplicate' },
                );
              }
            }
            const groceries = db.categories.find(x => x.name === 'Groceries');
            const n = live.length;
            tx = {
              id: uuid(),
              account_id: body.account_id ?? null,
              person_id: null,
              person_name: null,
              amount_paise: body.amount_paise,
              currency: 'INR',
              direction: 'out',
              kind: 'purchase',
              status: 'success',
              occurred_at: when,
              reference: null,
              counterparty_raw: c.store_name,
              note:
                body.note?.trim() ||
                `Smart Cart${c.store_name ? ` · ${c.store_name}` : ''} · ${n} item${n === 1 ? '' : 's'}`,
              source_memo: null,
              category_id: body.category_id ?? groceries?.id ?? null,
              category_name: body.category_id
                ? db.categories.find(x => x.id === body.category_id)?.name ?? null
                : groceries?.name ?? null,
              tags: [],
              source: 'manual',
              app_source: (body.app_source as Transaction['app_source']) ?? null,
              needs_review: false,
              merged_into_id: null,
              splits: [],
              created_at: ts,
              updated_at: ts,
              client_id: body.client_id,
            } as Transaction;
            db.transactions.push(tx);
            rebuildDerived(db);
          }
        }
        c.status = 'completed';
        c.completed_at = ts;
        c.cancelled_at = null;
        c.transaction_id = tx?.id ?? null;
        bump(c);
        recordHistory(c, ts);
        return out(c);
      }),
    linkCartPayment: (id, txId) =>
      respond(() => {
        const c = find(id);
        if (c.status !== 'completed') {
          throw conflict('finish the cart first (complete), then link its payment');
        }
        c.transaction_id = checkLinkable(c, txId).id;
        bump(c);
        return out(c);
      }),
    unlinkCartPayment: id =>
      respond(() => {
        const c = find(id);
        c.transaction_id = null;
        bump(c);
        return out(c);
      }),
    reconcileCart: (id, body) =>
      respond(() => {
        const c = find(id);
        if (c.status === 'cancelled') {
          throw conflict('this cart was cancelled');
        }
        c.bill_total_paise = body.bill_total_paise;
        c.bill_attachment_id = body.attachment_id ?? c.bill_attachment_id;
        c.version += 1;
        const live = c.items.filter(i => !i.deleted).map(itemOut).filter(i => i.priced);
        const est = totals(c.items, null, 80, c.bill_offers).total_paise;
        const r = compareBill(live, body.items ?? []);
        return {
          cart: out(c, false),
          estimate_paise: est,
          bill_total_paise: body.bill_total_paise,
          difference_paise: body.bill_total_paise - est,
          ...r,
        };
      }),
    applyBill: (id, body) => respond(() => applyBillTo(find(id), body)),
    lookupProduct: (code, format) =>
      respond(() => {
        if (code.length > 64) {
          throw invalid('barcode too long');
        }
        const gtin = normalizeGtin(code, format ?? null);
        if (!gtin) {
          throw new ApiError('validation_error', 'not a valid product barcode', 422, {
            code: 'invalid_barcode',
          });
        }
        const s = st();
        const mine = s.products.get(`b:${code.trim()}`) ?? s.products.get(`b:${gtin}`);
        const cat = DEMO_CATALOGUE[gtin];
        const r: ProductLookup = {
          barcode: gtin,
          scanned: code,
          lookup: 'ok',
          found: !!cat,
          name: cat?.name ?? null,
          brand: cat?.brand ?? null,
          quantity: cat?.quantity ?? null,
          image_url: null,
          source: cat ? 'openfoodfacts' : null,
          your_last: mine
            ? {
                name: mine.name,
                brand: mine.brand,
                unit: mine.unit,
                price_paise: mine.last_price_paise,
                mrp_paise: mine.last_mrp_paise,
                store: mine.last_store,
                at: mine.last_seen_at,
              }
            : null,
        };
        return r;
      }),
    listMyProducts: () =>
      respond(() =>
        Array.from(st().products.values()).sort((a, b) =>
          b.last_seen_at.localeCompare(a.last_seen_at),
        ),
      ),
    getProductHistory: q =>
      respond(() => {
        const rows = st()
          .history.filter(h => !q || h.name.toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) => b.observed_at.localeCompare(a.observed_at));
        const agg = new Map<string, ReturnType<typeof aggRow>>();
        for (const h of rows) {
          const a = agg.get(h.key) ?? aggRow(h);
          a.times += 1;
          a.min_price_paise = Math.min(a.min_price_paise, h.unit_price_paise);
          a.max_price_paise = Math.max(a.max_price_paise, h.unit_price_paise);
          a.first = h.unit_price_paise;
          agg.set(h.key, a);
        }
        return Array.from(agg.values()).map(({ first, ...a }) => ({
          ...a,
          change_paise: a.last_price_paise - first,
        }));
      }),
    getPriceHistory: key =>
      respond(() =>
        st()
          .history.filter(h => h.key === key)
          .sort((a, b) => b.observed_at.localeCompare(a.observed_at))
          .map(({ key: _k, barcode: _b, ...p }) => p),
      ),
  };
}

function aggRow(h: History) {
  return {
    key: h.key,
    barcode: h.barcode,
    name: h.name,
    unit: h.unit,
    last_price_paise: h.unit_price_paise,
    last_store: h.store_name,
    last_at: h.observed_at,
    min_price_paise: h.unit_price_paise,
    max_price_paise: h.unit_price_paise,
    times: 0,
    first: h.unit_price_paise,
  };
}

const WORD = /[a-z0-9]+/g;
const tokens = (s: string) =>
  new Set((s.toLowerCase().match(WORD) ?? []).filter(w => w.length > 1));

/** Same greedy name matching as the backend's compare_bill. */
export function compareBill(
  cartItems: { id: string; name: string; line_total_paise: number }[],
  billItems: { name: string; amount_paise: number }[],
) {
  const pairs: [number, number, number][] = [];
  cartItems.forEach((c, ci) =>
    billItems.forEach((b, bi) => {
      const ta = tokens(c.name);
      const tb = tokens(b.name);
      if (!ta.size || !tb.size) {
        return;
      }
      let inter = 0;
      ta.forEach(w => {
        if (tb.has(w)) {
          inter += 1;
        }
      });
      const s = inter / (ta.size + tb.size - inter);
      if (s >= 0.34) {
        pairs.push([s, ci, bi]);
      }
    }),
  );
  pairs.sort((a, b) => b[0] - a[0]);
  const usedC = new Set<number>();
  const usedB = new Set<number>();
  const matched = [];
  for (const [, ci, bi] of pairs) {
    if (usedC.has(ci) || usedB.has(bi)) {
      continue;
    }
    usedC.add(ci);
    usedB.add(bi);
    const c = cartItems[ci];
    const b = billItems[bi];
    matched.push({
      cart_item_id: c.id,
      name: c.name,
      bill_name: b.name,
      estimate_paise: c.line_total_paise,
      bill_paise: b.amount_paise,
      difference_paise: b.amount_paise - c.line_total_paise,
    });
  }
  return {
    matched,
    only_in_cart: cartItems
      .filter((_, i) => !usedC.has(i))
      .map(c => ({ cart_item_id: c.id, name: c.name, estimate_paise: c.line_total_paise })),
    only_on_bill: billItems
      .filter((_, i) => !usedB.has(i))
      .map(b => ({ name: b.name, bill_paise: b.amount_paise })),
  };
}

// ---------------- demo seed ----------------
type SeedItem = Partial<CartItemUpsert> & { name: string; unit_price_paise: number | null };

function seed(db: MockDb, s: CartState, now: () => Date) {
  const t = now().getTime();
  const iso = (msAgo: number) => new Date(t - msAgo).toISOString();
  const H = 3600e3;
  const D = 24 * H;
  const make = (
    store: string,
    startedAgo: number,
    status: StoredCart['status'],
    items: SeedItem[],
    extra: Partial<StoredCart> = {},
  ): StoredCart => {
    const id = uuid();
    const at = iso(startedAgo);
    const c: StoredCart = {
      id,
      store_name: store,
      currency: 'INR',
      budget_paise: null,
      warn_percent: 80,
      status,
      note: null,
      started_at: at,
      completed_at: null,
      cancelled_at: null,
      estimated_total_paise: 0,
      item_count: 0,
      transaction_id: null,
      bill_total_paise: null,
      bill_attachment_id: null,
      entry_mode: 'classic',
      bill_offers: [],
      bill_date: null,
      bill_tax_paise: null,
      bill_discount_paise: null,
      client_updated_at: at,
      version: 1,
      created_at: at,
      updated_at: at,
      items: items.map((it, i) => ({
        id: uuid(),
        cart_id: id,
        position: i,
        barcode: it.barcode ?? null,
        barcode_format: it.barcode ? 'ean_13' : null,
        name: it.name,
        brand: it.brand ?? null,
        unit: it.unit ?? 'pc',
        qty_milli: it.qty_milli ?? 1000,
        unit_price_paise: it.unit_price_paise,
        mrp_paise: it.mrp_paise ?? null,
        discount_paise: it.discount_paise ?? null,
        discount_bps: it.discount_bps ?? null,
        tax_inclusive: it.tax_inclusive ?? true,
        gst_bps: it.gst_bps ?? 0,
        price_source: it.price_source ?? 'manual',
        receipt_total_paise: it.receipt_total_paise ?? null,
        offer: it.offer ?? null,
        deleted: false,
        deleted_at: null,
        client_updated_at: at,
        created_at: at,
        updated_at: at,
      })),
      ...extra,
    };
    const tt = totals(c.items, c.budget_paise, c.warn_percent, c.bill_offers);
    c.estimated_total_paise = tt.total_paise;
    c.item_count = tt.line_count;
    return c;
  };

  // 1) the trip in progress
  s.carts.push(
    make(
      'Ratnadeep Supermarket',
      25 * 60e3,
      'active',
      [
        { name: 'Amul Butter', brand: 'Amul', barcode: '8901262150019', unit_price_paise: 5800, mrp_paise: 5800, price_source: 'last_price' },
        { name: 'Iodised Salt', brand: 'Tata', barcode: '8904725001330', unit_price_paise: 2800, mrp_paise: 2800, price_source: 'mrp_scan' },
        { name: 'Whole Wheat Atta 5 kg', brand: 'Aashirvaad', barcode: '8901725020187', unit_price_paise: 26500, mrp_paise: 29900, price_source: 'shelf_scan' },
        { name: 'Tomato', unit: 'kg', qty_milli: 750, unit_price_paise: 4000 },
        { name: 'Onion', unit: 'kg', qty_milli: 1200, unit_price_paise: 3500 },
        { name: 'Parle-G Gold Biscuits', brand: 'Parle', barcode: '8901063010031', qty_milli: 4000, unit_price_paise: 1000 },
        { name: 'Milk 1 L', unit: 'l', qty_milli: 2000, unit_price_paise: 6800, discount_bps: 500 },
        { name: 'Paneer 200 g', unit_price_paise: null },
        // Smart Shopping samples: a confirmed Buy 1 Get 1 offer, and an MRP-only estimate
        { name: 'Lays Classic 52 g', qty_milli: 2000, unit_price_paise: 2000, mrp_paise: 2000, price_source: 'store', offer: { kind: 'buy_get', buy: 1, get: 1, confirmed: true, id: 'demo-lays-bogo' } },
        { name: 'Clinic Plus Shampoo', unit_price_paise: null, mrp_paise: 35000 },
      ],
      { budget_paise: 60000, warn_percent: 80 },
    ),
  );

  // 2) completed trips linked to seeded payments (DMart / vegetable vendor)
  const dmart = db.transactions
    .filter(x => x.counterparty_raw === 'DMART' && x.direction === 'out' && x.status === 'success')
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  const dmartItems: SeedItem[] = [
    { name: 'Amul Butter', brand: 'Amul', barcode: '8901262150019', unit_price_paise: 5600, mrp_paise: 5800 },
    { name: 'Detergent Powder 1 kg', brand: 'Surf Excel', barcode: '8901030800030', unit_price_paise: 14000, mrp_paise: 15000 },
    { name: '2-Minute Noodles', brand: 'Maggi', barcode: '8901058171129', qty_milli: 2000, unit_price_paise: 5400 },
  ];
  if (dmart) {
    const est = totals(
      dmartItems.map(i => ({ ...i, qty_milli: i.qty_milli ?? 1000 })) as CartItemUpsert[],
    ).total_paise;
    if (dmart.amount_paise > est) {
      dmartItems.push({ name: 'Fruits & vegetables', unit_price_paise: dmart.amount_paise - est - 1500 > 0 ? dmart.amount_paise - est - 1500 : null });
    }
  }
  const startedAgo = dmart ? Math.max(H, t - Date.parse(dmart.occurred_at) + 40 * 60e3) : 6 * D;
  const done = make('DMart', startedAgo, 'completed', dmartItems);
  done.completed_at = dmart?.occurred_at ?? iso(6 * D - 40 * 60e3);
  done.transaction_id = dmart?.id ?? null;
  done.bill_total_paise = dmart?.amount_paise ?? null;
  // sample "Scan the full bill": every line carries the amount printed on the bill
  done.entry_mode = 'bill';
  for (const it of done.items.filter(i => i.unit_price_paise !== null)) {
    it.receipt_total_paise = line(it).line_total_paise;
    it.price_source = 'receipt';
  }
  s.carts.push(done);

  const sabzi = db.transactions.find(x => x.note === 'Sabzi' && x.direction === 'out');
  const veg = make('Vegetable vendor', sabzi ? t - Date.parse(sabzi.occurred_at) + 15 * 60e3 : 3 * D, 'completed', [
    { name: 'Tomato', unit: 'kg', qty_milli: 1000, unit_price_paise: 3600 },
    { name: 'Onion', unit: 'kg', qty_milli: 2000, unit_price_paise: 3200 },
    { name: 'Coriander', unit_price_paise: sabzi ? Math.max(0, sabzi.amount_paise - 3600 - 6400) : 1000 },
  ]);
  veg.completed_at = sabzi?.occurred_at ?? iso(3 * D);
  veg.transaction_id = sabzi?.id ?? null;
  s.carts.push(veg);

  // 3) a cancelled one
  s.carts.push(
    make('More Supermarket', 10 * D, 'cancelled', [
      { name: 'Sunflower Oil 1 L', unit: 'l', qty_milli: 1000, unit_price_paise: 16500 },
    ], { cancelled_at: iso(10 * D - 30 * 60e3) }),
  );

  // price history (+ two older butter prices so the trend chart has a story)
  for (const c of s.carts.filter(x => x.status === 'completed')) {
    for (const it of c.items) {
      if (it.unit_price_paise === null) {
        continue;
      }
      // (sample bills keep their unit prices, so history is the same)
      s.history.push({
        key: productKey(it.barcode, it.name),
        barcode: it.barcode,
        name: it.name,
        unit: it.unit,
        qty_milli: it.qty_milli,
        unit_price_paise: it.unit_price_paise,
        store_name: c.store_name,
        observed_at: c.completed_at!,
        cart_id: c.id,
      });
    }
  }
  [
    [5200, 45 * D, 'Ratnadeep Supermarket'],
    [5400, 24 * D, 'DMart'],
  ].forEach(([price, ago, store]) =>
    s.history.push({
      key: 'b:8901262150019',
      barcode: '8901262150019',
      name: 'Amul Butter',
      unit: 'pc',
      qty_milli: 1000,
      unit_price_paise: price as number,
      store_name: store as string,
      observed_at: iso(ago as number),
      cart_id: null,
    }),
  );
  for (const c of s.carts) {
    for (const it of c.items) {
      if (it.unit_price_paise !== null) {
        const key = productKey(it.barcode, it.name);
        const prev = s.products.get(key);
        if (!prev || prev.last_seen_at < c.started_at) {
          s.products.set(key, {
            key,
            barcode: it.barcode,
            name: it.name,
            brand: it.brand,
            unit: it.unit,
            last_price_paise: it.unit_price_paise,
            last_mrp_paise: it.mrp_paise,
            last_store: c.store_name,
            last_seen_at: c.started_at,
          });
        }
      }
    }
  }
}
