/**
 * Smart Cart local-first store (requirements 17–18).
 *
 * Unfinished carts live on the phone first: every add / edit / delete is applied locally at once
 * (totals recalculate immediately), persisted per signed-in user with `secureStore` (encrypted on
 * Android, survives the app being killed) and synced later with idempotent `PUT /v1/carts/{id}`
 * (client-generated ids + per-entity `client_updated_at`, last writer wins on the server). A retry or
 * an out-of-order replay is therefore harmless. Deletes are soft, so Undo is just another edit.
 *
 * Completion (linking / recording the payment) needs the server and is done by the screens; after it
 * the cart leaves this store and history comes from the API.
 */
import type { Api } from '../api/Api';
import type {
  Cart,
  CartItemUpsert,
  CartStatus,
  EntryMode,
  MyProduct,
  PriceSource,
} from '../api/cartTypes';
import { ApiError } from '../api/client';
import { secureStore } from '../native/secureStore';
import type { BarcodeFormat } from '../utils/barcode';
import {
  DEFAULT_WARN_PERCENT,
  safeTotals,
  type BillOffer,
  type CartTotals,
  type CartUnit,
  type ItemOffer,
} from '../utils/cartMath';
import { uuid } from '../utils/id';

const STORE_KEY = 'moneytrack.smartCart.v1.';
const PRODUCTS_KEY = 'moneytrack.smartCartProducts.v1.';
const MAX_PRODUCTS = 1500;

export interface LocalItem {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  barcode_format: BarcodeFormat | null;
  unit: CartUnit;
  qty_milli: number;
  unit_price_paise: number | null;
  mrp_paise: number | null;
  discount_paise: number | null;
  discount_bps: number | null;
  tax_inclusive: boolean;
  gst_bps: number | null;
  price_source: PriceSource | null;
  /** Smart Shopping: the bill's line amount (wins over every other price) */
  receipt_total_paise?: number | null;
  offer?: ItemOffer | null;
  position: number;
  deleted: boolean;
  client_updated_at: string;
}

export interface LocalCart {
  id: string;
  store_name: string | null;
  currency: string;
  budget_paise: number | null;
  warn_percent: number;
  note: string | null;
  status: CartStatus;
  started_at: string;
  client_updated_at: string;
  /** how this trip was started (Quick Calculator, Speak your list, Scan products, Scan the bill) */
  entry_mode?: EntryMode | null;
  bill_offers?: BillOffer[];
  items: LocalItem[];
  /** header changed since the last successful sync */
  dirty: boolean;
  /** ids of items changed since the last successful sync */
  dirtyItems: string[];
  /** server copy known (it was created there at least once) */
  synced: boolean;
  lastError: string | null;
}

export type NewItem = Partial<Omit<LocalItem, 'id' | 'client_updated_at' | 'position' | 'deleted'>> & {
  name: string;
};

export interface SyncResult {
  synced: number;
  failed: { cartId: string; message: string }[];
  pending: number;
}

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const isOffline = (e: unknown) => e instanceof ApiError && e.isOffline;

export function memoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async k => map.get(k) ?? null,
    setItem: async (k, v) => {
      map.set(k, v);
    },
    removeItem: async k => {
      map.delete(k);
    },
  };
}

export function toUpsert(it: LocalItem): CartItemUpsert {
  return {
    id: it.id,
    name: it.name,
    brand: it.brand,
    barcode: it.barcode,
    barcode_format: it.barcode_format,
    unit: it.unit,
    qty_milli: it.qty_milli,
    unit_price_paise: it.unit_price_paise,
    mrp_paise: it.mrp_paise,
    discount_paise: it.discount_paise,
    discount_bps: it.discount_bps,
    tax_inclusive: it.tax_inclusive,
    gst_bps: it.gst_bps,
    price_source: it.price_source,
    receipt_total_paise: it.receipt_total_paise ?? null,
    offer: it.offer ?? null,
    position: it.position,
    deleted: it.deleted,
    client_updated_at: it.client_updated_at,
  };
}

export function fromServer(c: Cart): LocalCart {
  return {
    id: c.id,
    store_name: c.store_name,
    currency: c.currency,
    budget_paise: c.budget_paise,
    warn_percent: c.warn_percent,
    note: c.note,
    status: c.status,
    started_at: c.started_at,
    client_updated_at: c.client_updated_at,
    entry_mode: c.entry_mode ?? null,
    bill_offers: c.bill_offers ?? [],
    items: (c.items ?? []).map(i => ({
      id: i.id,
      name: i.name,
      brand: i.brand,
      barcode: i.barcode,
      barcode_format: i.barcode_format,
      unit: i.unit,
      qty_milli: i.qty_milli,
      unit_price_paise: i.unit_price_paise,
      mrp_paise: i.mrp_paise,
      discount_paise: i.discount_paise,
      discount_bps: i.discount_bps,
      tax_inclusive: i.tax_inclusive,
      gst_bps: i.gst_bps,
      price_source: i.price_source,
      receipt_total_paise: i.receipt_total_paise ?? null,
      offer: i.offer ?? null,
      position: i.position,
      deleted: i.deleted,
      client_updated_at: i.client_updated_at,
    })),
    dirty: false,
    dirtyItems: [],
    synced: true,
    lastError: null,
  };
}

export function cartTotals(c: LocalCart): CartTotals {
  return safeTotals(c.items, c.budget_paise, c.warn_percent, c.bill_offers ?? null);
}

/** Product key shared with the backend: `b:<barcode>` or `n:<lowercased name>`. */
export function productKey(barcode: string | null | undefined, name: string): string {
  if (barcode && barcode.trim()) {
    return `b:${barcode.trim().slice(0, 64)}`;
  }
  return `n:${name.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200)}`;
}

export class CartStore {
  private carts: LocalCart[] = [];
  private products = new Map<string, MyProduct>();
  private scope: string | null = null;
  private loading: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private saving: Promise<void> | null = null;
  private saveAgain = false;
  private flushing: Promise<SyncResult> | null = null;
  private lastStamp = 0;
  private snapshot: LocalCart[] = [];

  constructor(
    private storage: KeyValueStorage = secureStore,
    private now: () => Date = () => new Date(),
  ) {}

  // ---------------- lifecycle ----------------
  /** Switch to (and load) a user's carts; null = nobody signed in. */
  use(scope: string | null, storage?: KeyValueStorage): Promise<void> {
    if (storage) {
      this.storage = storage;
    }
    if (scope === this.scope && this.loading) {
      return this.loading;
    }
    this.scope = scope;
    this.carts = [];
    this.products.clear();
    this.loading = (async () => {
      if (!scope) {
        this.emit();
        return;
      }
      try {
        const raw = await this.storage.getItem(STORE_KEY + scope);
        const parsed = raw ? (JSON.parse(raw) as LocalCart[]) : [];
        if (this.scope === scope && Array.isArray(parsed)) {
          this.carts = parsed;
        }
        const rawP = await this.storage.getItem(PRODUCTS_KEY + scope);
        const prods = rawP ? (JSON.parse(rawP) as MyProduct[]) : [];
        if (this.scope === scope && Array.isArray(prods)) {
          prods.forEach(p => this.products.set(p.key, p));
        }
      } catch {
        // corrupt or unreadable: start empty (the server keeps synced carts)
      }
      this.emit();
    })();
    return this.loading;
  }

  ready(): Promise<void> {
    return this.loading ?? Promise.resolve();
  }

  get currentScope(): string | null {
    return this.scope;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Stable array reference until something changes (for useSyncExternalStore-style hooks). */
  list(): LocalCart[] {
    return this.snapshot;
  }

  get(id: string): LocalCart | undefined {
    return this.carts.find(c => c.id === id);
  }

  get pending(): number {
    return this.carts.filter(c => c.dirty || c.dirtyItems.length).length;
  }

  private emit() {
    this.snapshot = [...this.carts];
    this.listeners.forEach(l => l());
  }

  /** Persist now; overlapping saves coalesce into one more write. */
  private save(): Promise<void> {
    this.emit();
    if (!this.scope) {
      return Promise.resolve();
    }
    if (this.saving) {
      this.saveAgain = true;
      return this.saving;
    }
    const scope = this.scope;
    this.saving = (async () => {
      do {
        this.saveAgain = false;
        try {
          if (this.carts.length) {
            await this.storage.setItem(STORE_KEY + scope, JSON.stringify(this.carts));
          } else {
            await this.storage.removeItem(STORE_KEY + scope);
          }
        } catch {
          // keep in memory; the next change retries
        }
      } while (this.saveAgain && this.scope === scope);
      this.saving = null;
    })();
    return this.saving;
  }

  /** Strictly increasing timestamps so two quick edits never tie. */
  private stamp(): string {
    const t = Math.max(this.now().getTime(), this.lastStamp + 1);
    this.lastStamp = t;
    return new Date(t).toISOString();
  }

  private mutate(id: string, fn: (c: LocalCart) => void): LocalCart {
    const i = this.carts.findIndex(c => c.id === id);
    if (i < 0) {
      throw new Error('cart not found');
    }
    const copy: LocalCart = {
      ...this.carts[i],
      items: [...this.carts[i].items],
      dirtyItems: [...this.carts[i].dirtyItems],
    };
    fn(copy);
    this.carts[i] = copy;
    this.save();
    return copy;
  }

  // ---------------- carts ----------------
  createCart(opts: {
    store_name?: string | null;
    currency?: string;
    budget_paise?: number | null;
    warn_percent?: number;
    entry_mode?: EntryMode | null;
  } = {}): LocalCart {
    const at = this.stamp();
    const cart: LocalCart = {
      id: uuid(),
      store_name: opts.store_name?.trim() || null,
      currency: opts.currency ?? 'INR',
      budget_paise: opts.budget_paise ?? null,
      warn_percent: opts.warn_percent ?? DEFAULT_WARN_PERCENT,
      note: null,
      status: 'active',
      started_at: at,
      client_updated_at: at,
      entry_mode: opts.entry_mode ?? null,
      bill_offers: [],
      items: [],
      dirty: true,
      dirtyItems: [],
      synced: false,
      lastError: null,
    };
    this.carts.unshift(cart);
    this.save();
    return cart;
  }

  updateCart(
    id: string,
    patch: Partial<
      Pick<
        LocalCart,
        'store_name' | 'budget_paise' | 'warn_percent' | 'note' | 'currency' | 'entry_mode' | 'bill_offers'
      >
    >,
  ): LocalCart {
    return this.mutate(id, c => {
      Object.assign(c, patch);
      c.client_updated_at = this.stamp();
      c.dirty = true;
    });
  }

  setStatus(id: string, status: 'active' | 'cancelled'): LocalCart {
    return this.mutate(id, c => {
      c.status = status;
      c.client_updated_at = this.stamp();
      c.dirty = true;
    });
  }

  /** Drop a cart from the phone (after completion, or a cancelled one the user cleared). */
  forget(id: string): void {
    this.carts = this.carts.filter(c => c.id !== id);
    this.save();
  }

  /** Take the server's copy (e.g. a cart started on another device, or after a rejected sync). */
  adopt(server: Cart): void {
    const local = fromServer(server);
    const i = this.carts.findIndex(c => c.id === server.id);
    if (i >= 0) {
      this.carts[i] = local;
    } else {
      this.carts.push(local);
    }
    this.save();
  }

  // ---------------- items ----------------
  addItem(cartId: string, item: NewItem): LocalItem {
    let created: LocalItem | null = null;
    this.mutate(cartId, c => {
      const position = c.items.reduce((m, i) => Math.max(m, i.position), -1) + 1;
      created = {
        id: uuid(),
        name: item.name.trim(),
        brand: item.brand ?? null,
        barcode: item.barcode ?? null,
        barcode_format: item.barcode_format ?? null,
        unit: item.unit ?? 'pc',
        qty_milli: item.qty_milli ?? 1000,
        unit_price_paise: item.unit_price_paise ?? null,
        mrp_paise: item.mrp_paise ?? null,
        discount_paise: item.discount_paise ?? null,
        discount_bps: item.discount_bps ?? null,
        tax_inclusive: item.tax_inclusive ?? true,
        gst_bps: item.gst_bps ?? null,
        price_source: item.price_source ?? null,
        receipt_total_paise: item.receipt_total_paise ?? null,
        offer: item.offer ?? null,
        position,
        deleted: false,
        client_updated_at: this.stamp(),
      };
      c.items.push(created);
      c.dirtyItems = Array.from(new Set([...c.dirtyItems, created.id]));
    });
    this.rememberLocal(created!);
    return created!;
  }

  updateItem(
    cartId: string,
    itemId: string,
    patch: Partial<Omit<LocalItem, 'id' | 'client_updated_at' | 'position'>>,
  ): LocalItem {
    let updated: LocalItem | null = null;
    this.mutate(cartId, c => {
      const i = c.items.findIndex(x => x.id === itemId);
      if (i < 0) {
        throw new Error('item not found');
      }
      updated = { ...c.items[i], ...patch, client_updated_at: this.stamp() };
      c.items[i] = updated;
      c.dirtyItems = Array.from(new Set([...c.dirtyItems, itemId]));
    });
    if (!(patch.deleted === true)) {
      this.rememberLocal(updated!);
    }
    return updated!;
  }

  /** Soft delete; returns the undo action. */
  deleteItem(cartId: string, itemId: string): () => void {
    this.updateItem(cartId, itemId, { deleted: true });
    return () => {
      if (this.get(cartId)?.items.some(i => i.id === itemId && i.deleted)) {
        this.updateItem(cartId, itemId, { deleted: false });
      }
    };
  }

  liveItems(cartId: string): LocalItem[] {
    return (this.get(cartId)?.items ?? []).filter(i => !i.deleted);
  }

  /** Live item with this barcode (deliberate rescans ask "add another or separate line?"). */
  findByBarcode(cartId: string, barcode: string): LocalItem | undefined {
    return this.liveItems(cartId).find(i => i.barcode === barcode);
  }

  // ---------------- remembered products (offline "your last price") ----------------
  private rememberLocal(it: LocalItem) {
    if (it.barcode_format === 'qr') {
      return;
    }
    const key = productKey(it.barcode, it.name);
    const prev = this.products.get(key);
    const cart = this.carts.find(c => c.items.some(i => i.id === it.id));
    this.products.set(key, {
      key,
      barcode: it.barcode,
      name: it.name,
      brand: it.brand,
      unit: it.unit,
      last_price_paise: it.unit_price_paise ?? prev?.last_price_paise ?? null,
      last_mrp_paise: it.mrp_paise ?? prev?.last_mrp_paise ?? null,
      last_store: cart?.store_name ?? prev?.last_store ?? null,
      last_seen_at: this.now().toISOString(),
    });
    this.saveProducts();
  }

  /** Merge the server's list (GET /v1/products/mine) into the device cache. */
  mergeProducts(list: MyProduct[]): void {
    for (const p of list) {
      const prev = this.products.get(p.key);
      if (!prev || prev.last_seen_at <= p.last_seen_at) {
        this.products.set(p.key, p);
      }
    }
    this.saveProducts();
  }

  product(barcode: string | null, name?: string): MyProduct | null {
    if (barcode) {
      const hit =
        this.products.get(productKey(barcode, '')) ??
        Array.from(this.products.values()).find(p => p.barcode === barcode);
      if (hit) {
        return hit;
      }
    }
    return name ? this.products.get(productKey(null, name)) ?? null : null;
  }

  /** Name suggestions for manual entry. */
  searchProducts(q: string, limit = 6): MyProduct[] {
    const s = q.trim().toLowerCase();
    if (s.length < 2) {
      return [];
    }
    return Array.from(this.products.values())
      .filter(p => p.name.toLowerCase().includes(s))
      .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
      .slice(0, limit);
  }

  private saveProducts() {
    if (!this.scope) {
      return;
    }
    let all = Array.from(this.products.values());
    if (all.length > MAX_PRODUCTS) {
      all = all
        .sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at))
        .slice(0, MAX_PRODUCTS);
      this.products = new Map(all.map(p => [p.key, p]));
    }
    this.storage
      .setItem(PRODUCTS_KEY + this.scope, JSON.stringify(all))
      .catch(() => undefined);
  }

  // ---------------- sync ----------------
  /**
   * Push every changed cart (header + changed items) with idempotent PUTs. Offline / 5xx: kept for
   * the next try. A 4xx (e.g. the cart was completed on another device) adopts the server copy.
   */
  flush(api: Api): Promise<SyncResult> {
    if (this.flushing) {
      return this.flushing;
    }
    this.flushing = (async () => {
      await this.ready();
      let synced = 0;
      const failed: SyncResult['failed'] = [];
      try {
        for (const cart of this.carts.filter(c => c.dirty || c.dirtyItems.length)) {
          const sentAt = cart.client_updated_at;
          const sentItems = new Map(
            cart.items
              .filter(i => cart.dirtyItems.includes(i.id))
              .map(i => [i.id, i.client_updated_at]),
          );
          try {
            const server = await api.putCart(cart.id, {
              store_name: cart.store_name,
              currency: cart.currency,
              budget_paise: cart.budget_paise,
              warn_percent: cart.warn_percent,
              note: cart.note,
              started_at: cart.started_at,
              status: cart.status === 'cancelled' ? 'cancelled' : 'active',
              entry_mode: cart.entry_mode ?? null,
              bill_offers: cart.bill_offers ?? [],
              client_updated_at: cart.client_updated_at,
              items: cart.items.filter(i => sentItems.has(i.id)).map(toUpsert),
            });
            const cur = this.get(cart.id);
            if (cur) {
              this.mutateSilently(cart.id, c => {
                c.synced = true;
                c.lastError = null;
                if (c.client_updated_at === sentAt) {
                  c.dirty = false;
                }
                c.dirtyItems = c.dirtyItems.filter(id => {
                  const it = c.items.find(i => i.id === id);
                  return !it || it.client_updated_at !== sentItems.get(id);
                });
                if (server.status === 'completed') {
                  c.status = 'completed';
                }
              });
            }
            synced += 1;
          } catch (e) {
            if (isOffline(e) || (e instanceof ApiError && e.status >= 500)) {
              break; // keep everything for the next attempt
            }
            const message = e instanceof Error ? e.message : String(e);
            failed.push({ cartId: cart.id, message });
            try {
              this.adopt(await api.getCart(cart.id));
            } catch {
              this.mutateSilently(cart.id, c => {
                c.lastError = message;
                c.dirty = false;
                c.dirtyItems = [];
              });
            }
          }
        }
      } finally {
        this.flushing = null;
      }
      await this.save();
      return { synced, failed, pending: this.pending };
    })();
    return this.flushing;
  }

  private mutateSilently(id: string, fn: (c: LocalCart) => void) {
    const i = this.carts.findIndex(c => c.id === id);
    if (i >= 0) {
      const copy = { ...this.carts[i], items: [...this.carts[i].items] };
      fn(copy);
      this.carts[i] = copy;
    }
  }

  /** Pull active carts that exist only on the server (other device / reinstall) and the product cache. */
  async pull(api: Api): Promise<void> {
    await this.ready();
    const active = await api.listCarts({ status: 'active', limit: 50 });
    for (const summary of active.items) {
      if (!this.get(summary.id)) {
        this.adopt(await api.getCart(summary.id));
      }
    }
    // carts completed / cancelled elsewhere: refresh local copies that have nothing unsent
    const activeIds = new Set(active.items.map(c => c.id));
    for (const c of this.carts.filter(
      x => x.synced && x.status === 'active' && !x.dirty && !x.dirtyItems.length && !activeIds.has(x.id),
    )) {
      try {
        const server = await api.getCart(c.id);
        if (server.status === 'completed') {
          this.forget(c.id);
        } else {
          this.adopt(server);
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) {
          this.forget(c.id);
        }
      }
    }
    try {
      this.mergeProducts(await api.listMyProducts());
    } catch {
      // optional
    }
  }
}

/** Shared instance used by the app. */
export const cartStore = new CartStore();

export function newClientId(): string {
  return `cart-pay-${uuid()}`;
}
