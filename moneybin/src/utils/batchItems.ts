/**
 * Continuous scan → cart rows to review. Pure (jest-tested).
 *
 * A price / offer label belongs to the barcode scanned just before it (people scan the pack, then its
 * shelf label). A label before any barcode becomes its own row without a name. Prices come only from
 * labels (never from a barcode); offers read from labels stay unconfirmed until the user says yes.
 */
import type { BatchEntry } from '../native/smartScan';
import type { ItemOffer, PriceSource } from './cartMath';
import { MIN_CONFIDENCE } from './mrpParse';

export interface KnownProduct {
  name: string;
  unit: 'pc' | 'kg' | 'l';
  last_price_paise: number | null;
}

export interface BatchRow {
  barcode: string | null;
  format: Extract<BatchEntry, { kind: 'barcode' }>['format'] | null;
  /** pieces */
  count: number;
  /** remembered name (null → the app shows "Item <code>") */
  name: string | null;
  unit: 'pc' | 'kg' | 'l';
  unit_price_paise: number | null;
  price_source: PriceSource | null;
  mrp_paise: number | null;
  /** offer read from a label: always unconfirmed */
  offer: ItemOffer | null;
  /** a label was read but had no clear price */
  labelUnclear: boolean;
}

const ITEM_OFFERS = ['percent', 'flat', 'buy_get', 'multi_price', 'qty_price'];

export function batchToRows(
  entries: BatchEntry[],
  known: (barcode: string) => KnownProduct | null = () => null,
): BatchRow[] {
  const rows: BatchRow[] = [];
  let last: BatchRow | null = null;
  for (const e of entries) {
    if (e.kind === 'barcode') {
      const k = known(e.value);
      last = {
        barcode: e.value,
        format: e.format,
        count: Math.max(1, e.count),
        name: k?.name ?? null,
        unit: k?.unit ?? 'pc',
        unit_price_paise: k?.last_price_paise ?? null,
        price_source: k?.last_price_paise != null ? 'last_price' : null,
        mrp_paise: null,
        offer: null,
        labelUnclear: false,
      };
      rows.push(last);
      continue;
    }
    const target: BatchRow =
      last ?? {
        barcode: null,
        format: null,
        count: 1,
        name: null,
        unit: 'pc',
        unit_price_paise: null,
        price_source: null,
        mrp_paise: null,
        offer: null,
        labelUnclear: false,
      };
    if (!last) {
      rows.push(target);
      last = target;
    }
    const m = e.mrp;
    let used = false;
    if (m.mrp_paise !== null && m.mrp_confidence >= MIN_CONFIDENCE) {
      target.mrp_paise = m.mrp_paise;
      used = true;
    }
    if (m.price_paise !== null && m.price_confidence >= MIN_CONFIDENCE) {
      // a labelled shop price beats a remembered one (the user still confirms by tapping Add)
      target.unit_price_paise = m.price_paise;
      target.price_source = 'shelf_scan';
      used = true;
    }
    if (e.offer && ITEM_OFFERS.includes(e.offer.offer.kind)) {
      target.offer = { ...(e.offer.offer as ItemOffer), confirmed: false };
      used = true;
    }
    target.labelUnclear = !used;
  }
  return rows;
}
