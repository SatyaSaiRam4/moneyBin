/**
 * Smart Cart — "Smart Cart" section of Backend/API_CONTRACT.md.
 * Carts are ESTIMATES and never count as spending; only the payment a completed cart is linked to
 * (a normal transaction) counts, once.
 */
import type { ISODateTime, UUID } from './types';
import type { BarcodeFormat } from '../utils/barcode';
import type {
  OfferStatus,
  BillOffer,
  CartTotals,
  CartUnit,
  ItemOffer,
  PriceSource,
} from '../utils/cartMath';

export type CartStatus = 'active' | 'completed' | 'cancelled';
export type EntryMode = 'classic' | 'calculator' | 'voice' | 'scan' | 'bill';
export type EffectivePriceSource = PriceSource | 'mrp';

/** Planned (before the bill) vs actual. "saved" only when the bill or a confirmed offer backs it. */
export interface BillCheck {
  planned_paise: number;
  actual_paise: number;
  difference_paise: number;
  kind: 'same' | 'more' | 'saved' | 'less';
  planned_is_estimate: boolean;
}
export type { PriceSource, ItemOffer, BillOffer };

export interface CartItem {
  id: UUID;
  cart_id: UUID;
  position: number;
  barcode: string | null;
  barcode_format: BarcodeFormat | null;
  name: string;
  brand: string | null;
  unit: CartUnit;
  qty_milli: number;
  /** null = price not known yet (never guessed) */
  unit_price_paise: number | null;
  mrp_paise: number | null;
  discount_paise: number | null;
  discount_bps: number | null;
  tax_inclusive: boolean;
  gst_bps: number;
  price_source: PriceSource | null;
  priced: boolean;
  line_total_paise: number;
  tax_paise: number;
  discount_applied_paise: number;
  /** Smart Shopping: the line as printed on the bill (wins over every other price) */
  receipt_total_paise: number | null;
  offer: ItemOffer | null;
  /** where the counted price came from: receipt / store / offer / manual / mrp (estimate) */
  effective_price_source: EffectivePriceSource | null;
  estimate: boolean;
  offer_discount_paise: number;
  offer_status: OfferStatus | null;
  savings_vs_mrp_paise: number;
  deleted: boolean;
  deleted_at: ISODateTime | null;
  client_updated_at: ISODateTime;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
}

export interface CartPayment {
  transaction_id: UUID;
  amount_paise: number;
  occurred_at: ISODateTime;
  status: string;
  label: string | null;
}

export interface Cart {
  id: UUID;
  store_name: string | null;
  currency: string;
  budget_paise: number | null;
  warn_percent: number;
  status: CartStatus;
  note: string | null;
  started_at: ISODateTime;
  completed_at: ISODateTime | null;
  cancelled_at: ISODateTime | null;
  estimated_total_paise: number;
  item_count: number;
  transaction_id: UUID | null;
  payment: CartPayment | null;
  bill_total_paise: number | null;
  bill_attachment_id: UUID | null;
  bill_difference_paise: number | null;
  entry_mode: EntryMode | null;
  bill_offers: BillOffer[];
  bill_date: string | null;
  bill_tax_paise: number | null;
  bill_discount_paise: number | null;
  bill_check: BillCheck | null;
  client_updated_at: ISODateTime;
  version: number;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
  totals: CartTotals;
  /** present on GET /carts/{id} and PUT responses; absent in lists */
  items?: CartItem[];
}

/** Body of PUT /v1/carts/{id}/items/{item_id} and of each `items[]` entry in a cart PUT. */
export interface CartItemUpsert {
  id: UUID;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  barcode_format?: BarcodeFormat | null;
  unit: CartUnit;
  qty_milli: number;
  unit_price_paise: number | null;
  mrp_paise?: number | null;
  discount_paise?: number | null;
  discount_bps?: number | null;
  tax_inclusive: boolean;
  gst_bps?: number | null;
  price_source?: PriceSource | null;
  receipt_total_paise?: number | null;
  offer?: ItemOffer | null;
  position: number;
  deleted: boolean;
  client_updated_at: ISODateTime;
}

export interface CartUpsert {
  store_name?: string | null;
  currency?: string;
  budget_paise?: number | null;
  warn_percent?: number;
  note?: string | null;
  started_at?: ISODateTime;
  status?: 'active' | 'cancelled';
  entry_mode?: EntryMode | null;
  bill_offers?: BillOffer[] | null;
  client_updated_at: ISODateTime;
  items?: CartItemUpsert[];
}

/** One checked line of a scanned bill (POST /v1/carts/{id}/apply-bill). */
export interface BillLineIn {
  id?: UUID;
  cart_item_id?: UUID | null;
  name: string;
  unit?: CartUnit;
  qty_milli?: number;
  unit_price_paise?: number | null;
  mrp_paise?: number | null;
  amount_paise: number;
}

export interface ApplyBill {
  bill_total_paise: number;
  store_name?: string | null;
  bill_date?: string | null;
  tax_paise?: number | null;
  discount_paise?: number | null;
  attachment_id?: UUID | null;
  items: BillLineIn[];
  add_missing?: boolean;
  client_updated_at: ISODateTime;
}

export interface ApplyBillResult {
  cart: Cart;
  matched: number;
  added: number;
  bill_check: BillCheck | null;
}

export interface PaymentCandidate {
  transaction_id: UUID;
  amount_paise: number;
  amount_diff_paise: number;
  occurred_at: ISODateTime;
  status: string;
  source: string;
  app_source: string | null;
  label: string | null;
  has_receipt: boolean;
  /** set when the payment already settles another cart (duplicate check only) */
  linked_cart_id: UUID | null;
  score: number;
}

export type CompleteCart =
  | { mode: 'link'; transaction_id: UUID }
  | {
      mode: 'record';
      amount_paise: number;
      occurred_at?: ISODateTime;
      account_id?: UUID | null;
      category_id?: UUID | null;
      note?: string | null;
      app_source?: string | null;
      client_id?: string;
      force?: boolean;
    }
  | { mode: 'none' };

export interface BillItem {
  name: string;
  amount_paise: number;
}

export interface Reconciliation {
  cart: Cart;
  estimate_paise: number;
  bill_total_paise: number;
  difference_paise: number;
  matched: {
    cart_item_id: UUID | null;
    name: string;
    bill_name: string;
    estimate_paise: number;
    bill_paise: number;
    difference_paise: number;
  }[];
  only_in_cart: { cart_item_id: UUID | null; name: string; estimate_paise: number }[];
  only_on_bill: { name: string; bill_paise: number }[];
}

export interface ProductLookup {
  barcode: string;
  scanned: string;
  /** ok | unavailable (lookup failed → manual entry) | disabled */
  lookup: 'ok' | 'unavailable' | 'disabled';
  found: boolean;
  name: string | null;
  brand: string | null;
  quantity: string | null;
  image_url: string | null;
  source: 'openfoodfacts' | null;
  /** the user's own remembered product — "your last price", editable */
  your_last: {
    name: string;
    brand: string | null;
    unit: CartUnit;
    price_paise: number | null;
    mrp_paise: number | null;
    store: string | null;
    at: ISODateTime;
  } | null;
}

export interface MyProduct {
  key: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  unit: CartUnit;
  last_price_paise: number | null;
  last_mrp_paise: number | null;
  last_store: string | null;
  last_seen_at: ISODateTime;
}

export interface ProductHistoryRow {
  key: string;
  barcode: string | null;
  name: string;
  unit: CartUnit;
  last_price_paise: number;
  last_store: string | null;
  last_at: ISODateTime;
  min_price_paise: number;
  max_price_paise: number;
  times: number;
  change_paise: number;
}

export interface PricePoint {
  unit_price_paise: number;
  unit: CartUnit;
  qty_milli: number;
  store_name: string | null;
  observed_at: ISODateTime;
  cart_id: UUID | null;
  name: string;
}

export interface CartsApi {
  listCarts(filter?: {
    status?: CartStatus;
    limit?: number;
    offset?: number;
  }): Promise<{ items: Cart[]; total: number }>;
  getCart(id: UUID, opts?: { include_deleted?: boolean }): Promise<Cart>;
  /** Idempotent create/update (+ optional item batch). Offline sync replays this. */
  putCart(id: UUID, body: CartUpsert): Promise<Cart>;
  deleteCart(id: UUID): Promise<void>;
  putCartItem(
    cartId: UUID,
    itemId: UUID,
    body: CartItemUpsert,
  ): Promise<{ item: CartItem | null; cart: Cart; applied: boolean }>;
  cancelCart(id: UUID): Promise<Cart>;
  resumeCart(id: UUID): Promise<Cart>;
  getPaymentCandidates(
    id: UUID,
    amount_paise?: number,
  ): Promise<{ target_paise: number; items: PaymentCandidate[] }>;
  /** 409 `possible_duplicate` (details.candidates) when recording a payment that looks recorded. */
  completeCart(id: UUID, body: CompleteCart): Promise<Cart>;
  linkCartPayment(id: UUID, transaction_id: UUID): Promise<Cart>;
  unlinkCartPayment(id: UUID): Promise<Cart>;
  reconcileCart(
    id: UUID,
    body: { bill_total_paise: number; attachment_id?: UUID | null; items?: BillItem[] },
  ): Promise<Reconciliation>;
  /** Fill / complete a cart from its scanned bill. Never creates a payment. */
  applyBill(id: UUID, body: ApplyBill): Promise<ApplyBillResult>;
  lookupProduct(code: string, format?: BarcodeFormat | null): Promise<ProductLookup>;
  listMyProducts(): Promise<MyProduct[]>;
  getProductHistory(q?: string): Promise<ProductHistoryRow[]>;
  getPriceHistory(key: string): Promise<PricePoint[]>;
}
