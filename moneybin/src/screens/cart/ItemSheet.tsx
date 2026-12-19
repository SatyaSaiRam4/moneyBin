import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { ProductLookup } from '../../api/cartTypes';
import {
  BigActionButton,
  Button,
  Chip,
  InfoNote,
  MoreOptions,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import type { LocalItem, NewItem } from '../../services/cartStore';
import { usePrefs } from '../../state/PrefsContext';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import type { StringKey } from '../../i18n';
import type { BarcodeFormat } from '../../utils/barcode';
import {
  formatQty,
  isValidItem,
  line,
  normalizeQty,
  type CartUnit,
  type InputUnit,
  type ItemOffer,
} from '../../utils/cartMath';
import { describeOffer } from '../../utils/offerParse';
import type { MrpReading } from '../../utils/mrpParse';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { CartAmount, useMoney } from './CartWidgets';

const GST_CHOICES = [0, 500, 1200, 1800, 2800];

export interface ItemDraft {
  name?: string;
  brand?: string | null;
  barcode?: string | null;
  barcode_format?: BarcodeFormat | null;
  unit?: CartUnit;
  qty_milli?: number;
  unit_price_paise?: number | null;
  mrp_paise?: number | null;
  price_source?: LocalItem['price_source'];
  /** an offer read from a shelf label (unconfirmed until the user says yes) */
  offer?: ItemOffer | null;
}

type OfferKind = 'none' | 'percent' | 'flat' | 'bogo' | 'buy_get' | 'multi_price' | 'qty_price';
const OFFER_KINDS: { kind: OfferKind; key: StringKey }[] = [
  { kind: 'none', key: 'shop.item.offerNone' },
  { kind: 'percent', key: 'shop.offer.kind.percent' },
  { kind: 'flat', key: 'shop.offer.kind.flat' },
  { kind: 'bogo', key: 'shop.offer.kind.bogo' },
  { kind: 'buy_get', key: 'shop.offer.kind.buyGet' },
  { kind: 'multi_price', key: 'shop.offer.kind.multi' },
  { kind: 'qty_price', key: 'shop.offer.kind.qtyPrice' },
];

function offerToForm(o: ItemOffer | null | undefined): { kind: OfferKind; a: string; b: string } {
  if (!o) {
    return { kind: 'none', a: '', b: '' };
  }
  switch (o.kind) {
    case 'percent':
      return { kind: 'percent', a: String(o.bps / 100), b: '' };
    case 'flat':
      return { kind: 'flat', a: paiseToInput(o.paise), b: '' };
    case 'buy_get':
      return o.buy === 1 && o.get === 1
        ? { kind: 'bogo', a: '', b: '' }
        : { kind: 'buy_get', a: String(o.buy), b: String(o.get) };
    case 'multi_price':
      return { kind: 'multi_price', a: String(o.count), b: paiseToInput(o.price_paise) };
    case 'qty_price':
      return {
        kind: 'qty_price',
        a: String(Math.floor(o.min_qty_milli / 1000)),
        b: paiseToInput(o.unit_price_paise),
      };
  }
}

const wholeNumber = (v: string): number | null =>
  /^\d{1,4}$/.test(v.trim()) && Number(v) > 0 ? Number(v) : null;

/** Form → offer (null for "No offer"; 'bad' when a field is missing or wrong). */
function formToOffer(
  kind: OfferKind,
  a: string,
  b: string,
  confirmed: boolean,
  id: string | undefined,
): ItemOffer | null | 'bad' {
  const base = { confirmed, ...(id ? { id } : {}) };
  switch (kind) {
    case 'none':
      return null;
    case 'percent': {
      const n = Number(a.replace(',', '.'));
      return Number.isFinite(n) && n > 0 && n <= 100
        ? { kind: 'percent', bps: Math.round(n * 100), ...base }
        : 'bad';
    }
    case 'flat': {
      const p = parseRupeesToPaise(a);
      return p && p > 0 ? { kind: 'flat', paise: p, ...base } : 'bad';
    }
    case 'bogo':
      return { kind: 'buy_get', buy: 1, get: 1, ...base };
    case 'buy_get': {
      const buy = wholeNumber(a);
      const get = wholeNumber(b);
      return buy && get ? { kind: 'buy_get', buy, get, ...base } : 'bad';
    }
    case 'multi_price': {
      const count = wholeNumber(a);
      const p = parseRupeesToPaise(b);
      return count && count >= 2 && p !== null && p >= 0
        ? { kind: 'multi_price', count, price_paise: p, ...base }
        : 'bad';
    }
    case 'qty_price': {
      const min = wholeNumber(a);
      const p = parseRupeesToPaise(b);
      return min && p !== null && p >= 0
        ? { kind: 'qty_price', min_qty_milli: min * 1000, unit_price_paise: p, ...base }
        : 'bad';
    }
  }
}

interface Props {
  visible: boolean;
  onClose: () => void;
  currency: string;
  /** editing an existing line */
  item?: LocalItem | null;
  /** new line (from a scan or manual entry) */
  draft?: ItemDraft | null;
  lookup?: ProductLookup | null;
  /** a price label just read with the MRP scanner */
  reading?: MrpReading | null;
  lookingUp?: boolean;
  canScan: boolean;
  onScanPrice?: () => void;
  onSave: (item: NewItem, opts: { next: boolean }) => void;
  onRemove?: () => void;
  /** open "Past prices" for this product (price history is reached from here) */
  onPastPrices?: (barcode: string | null, name: string) => void;
}

function initialUnit(unit: CartUnit, qty: number): { u: InputUnit; q: string } {
  if (unit === 'pc') {
    return { u: 'pc', q: String(Math.max(1, Math.floor(qty / 1000))) };
  }
  if (qty < 1000) {
    return { u: unit === 'kg' ? 'g' : 'ml', q: String(qty) };
  }
  return { u: unit, q: formatQty(qty, unit).split(' ')[0] };
}

export function ItemSheet({
  visible,
  onClose,
  currency,
  item,
  draft,
  lookup,
  reading,
  lookingUp,
  canScan,
  onScanPrice,
  onSave,
  onRemove,
  onPastPrices,
}: Props) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  const srcBarcode = (item ?? draft)?.barcode ?? null;
  const srcFormat = (item ?? draft)?.barcode_format ?? null;
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState<InputUnit>('pc');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [discMode, setDiscMode] = useState<'amt' | 'pct'>('amt');
  const [disc, setDisc] = useState('');
  const [taxIncl, setTaxIncl] = useState(true);
  const [gst, setGst] = useState(1800);
  const [source, setSource] = useState<LocalItem['price_source']>(null);
  const [offerKind, setOfferKind] = useState<OfferKind>('none');
  const [offerA, setOfferA] = useState('');
  const [offerB, setOfferB] = useState('');
  const [offerOk, setOfferOk] = useState(false);
  const [offerId, setOfferId] = useState<string | undefined>(undefined);
  const [touched, setTouched] = useState(false);

  // reset whenever the sheet opens for a new subject
  useEffect(() => {
    if (!visible) {
      return;
    }
    const s = item ?? draft ?? {};
    const iu = initialUnit(s.unit ?? 'pc', s.qty_milli ?? 1000);
    setName(s.name ?? '');
    setBrand(s.brand ?? '');
    setUnit(iu.u);
    setQty(iu.q);
    setPrice(
      s.unit_price_paise !== null && s.unit_price_paise !== undefined
        ? paiseToInput(s.unit_price_paise)
        : '',
    );
    setMrp(s.mrp_paise ? paiseToInput(s.mrp_paise) : '');
    const it = item ?? null;
    setDiscMode(it?.discount_bps !== null && it?.discount_bps !== undefined ? 'pct' : 'amt');
    setDisc(
      it?.discount_paise
        ? paiseToInput(it.discount_paise)
        : it?.discount_bps
        ? String(it.discount_bps / 100)
        : '',
    );
    setTaxIncl(it ? it.tax_inclusive : true);
    setGst(it?.gst_bps ?? 1800);
    setSource(s.price_source ?? null);
    const o = (item ?? draft)?.offer ?? null;
    const f = offerToForm(o);
    setOfferKind(f.kind);
    setOfferA(f.a);
    setOfferB(f.b);
    setOfferOk(o?.confirmed === true);
    setOfferId(o?.id);
    setTouched(false);
  }, [visible, item, draft]);

  // product details arriving after the sheet opened (lookup is async)
  useEffect(() => {
    if (!visible || item || !lookup) {
      return;
    }
    if (lookup.your_last) {
      setName(n => n || lookup.your_last!.name);
      setBrand(b => b || lookup.your_last!.brand || '');
    } else if (lookup.found && lookup.name) {
      setName(n => n || [lookup.name, lookup.quantity].filter(Boolean).join(' '));
      setBrand(b => b || lookup.brand || '');
    }
  }, [visible, item, lookup]);

  // a price label read by the MRP scanner (only confident values are filled)
  useEffect(() => {
    if (!visible || !reading) {
      return;
    }
    if (reading.mrp_paise) {
      setMrp(paiseToInput(reading.mrp_paise));
    }
    const p = reading.price_paise ?? reading.mrp_paise;
    if (p) {
      setPrice(paiseToInput(p));
      setSource(reading.price_paise ? 'shelf_scan' : 'mrp_scan');
    }
  }, [visible, reading]);

  const built = useMemo(() => {
    const q = normalizeQty(qty, unit);
    const priceP = price.trim() ? parseRupeesToPaise(price) : null;
    const mrpP = mrp.trim() ? parseRupeesToPaise(mrp) : null;
    let dPaise: number | null = null;
    let dBps: number | null = null;
    let discErr = false;
    if (disc.trim()) {
      if (discMode === 'amt') {
        dPaise = parseRupeesToPaise(disc);
        discErr = dPaise === null || dPaise < 0;
      } else {
        const n = Number(disc.replace(',', '.'));
        discErr = !Number.isFinite(n) || n < 0 || n > 100;
        dBps = discErr ? null : Math.round(n * 100);
      }
    }
    const offer = formToOffer(offerKind, offerA, offerB, offerOk, offerId);
    if (offer) {
      // an offer and a typed discount never stack (no double discount): the offer wins
      dPaise = null;
      dBps = null;
    }
    const errors = {
      offer: offer === 'bad' ? t('shop.offer.incomplete') : null,
      name: !name.trim() ? t('cart.item.errName') : null,
      qty: !q ? t('cart.item.errQty') : null,
      price:
        price.trim() && (priceP === null || priceP < 0) ? t('cart.item.errPrice') : null,
      mrp: mrp.trim() && (mrpP === null || mrpP <= 0) ? t('cart.item.errPrice') : null,
      disc: discErr ? t('cart.item.errDiscount') : null,
    };
    const value: NewItem = {
      name: name.trim(),
      brand: brand.trim() || null,
      barcode: srcBarcode,
      barcode_format: srcFormat,
      unit: q?.unit ?? 'pc',
      qty_milli: q?.qty_milli ?? 1000,
      unit_price_paise: priceP,
      mrp_paise: mrpP,
      discount_paise: dPaise,
      discount_bps: dBps,
      tax_inclusive: taxIncl,
      gst_bps: taxIncl ? null : gst,
      price_source: priceP === null ? null : source ?? 'manual',
      offer: offer === 'bad' ? null : offer,
    };
    const ok =
      !Object.values(errors).some(Boolean) &&
      isValidItem({ ...value, qty_milli: value.qty_milli! });
    const preview = ok ? line({ ...value, qty_milli: value.qty_milli! }) : null;
    return { value, errors, ok, preview };
  }, [
    name,
    brand,
    unit,
    qty,
    price,
    mrp,
    disc,
    discMode,
    taxIncl,
    gst,
    source,
    srcBarcode,
    srcFormat,
    offerKind,
    offerA,
    offerB,
    offerOk,
    offerId,
    t,
  ]);
  const offerValue = built.value.offer ?? null;
  const offerText = offerValue
    ? (() => {
        const d = describeOffer(offerValue);
        return t(d.key as StringKey, d.vars);
      })()
    : null;

  const save = (next: boolean) => {
    setTouched(true);
    if (!built.ok) {
      return;
    }
    onSave(built.value, { next });
  };

  /** −/+ next to the quantity: 1 piece, 50 g/ml, or half a kg/L at a time. */
  const bumpQty = (dir: 1 | -1) => {
    const step = unit === 'pc' ? 1 : unit === 'g' || unit === 'ml' ? 50 : 0.5;
    const cur = Number(qty.replace(',', '.'));
    const base = Number.isFinite(cur) ? cur : 0;
    const nextQ = Math.max(step, Math.round((base + dir * step) * 1000) / 1000);
    setQty(String(nextQ));
  };
  // keep "More options" open when this item already uses one of them
  const hasAdvanced = !!(
    item &&
    (item.brand ||
      item.discount_paise ||
      item.discount_bps ||
      !item.tax_inclusive)
  );

  const priceLabel = t(
    `cart.item.pricePer.${unit === 'pc' ? 'pc' : unit === 'g' || unit === 'kg' ? 'kg' : 'l'}` as StringKey,
  );
  const last = !item ? lookup?.your_last : null;
  const unitOpts: { value: InputUnit; label: string }[] = (
    ['pc', 'g', 'kg', 'ml', 'l'] as InputUnit[]
  ).map(u => ({ value: u, label: t(`cart.unit.${u}` as StringKey) }));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      tall
      title={item ? t('cart.item.edit') : t('cart.item.new')}
      subtitle={srcBarcode ? t('cart.item.barcode', { code: srcBarcode }) : undefined}
      footer={
        <View>
          <View style={styles.totalRow}>
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('cart.item.lineTotal')}
            </Text>
            {built.preview?.priced ? (
              <CartAmount paise={built.preview.line_total_paise} currency={currency} style={type.amount} />
            ) : (
              <Text style={[type.small, { color: colors.warning }]}>
                {t('cart.item.noTotal')}
              </Text>
            )}
          </View>
          {built.preview?.estimate ? (
            <Text style={[type.caption, styles.note, { color: colors.warning }]} testID="cart-item-estimate">
              {`⚠ ${t('shop.tag.estimate')}`}
            </Text>
          ) : built.preview && built.preview.savings_vs_mrp_paise > 0 ? (
            <Text style={[type.caption, styles.note, { color: colors.gold }]} testID="cart-item-saves">
              {t('shop.item.savesVsMrp', { amount: money(built.preview.savings_vs_mrp_paise, currency) })}
            </Text>
          ) : null}
          <View style={styles.row}>
            {item && onRemove ? (
              <Button
                label={t('cart.item.remove')}
                variant="ghost"
                onPress={onRemove}
                style={styles.flex}
                testID="cart-item-remove"
              />
            ) : null}
            {!item && canScan ? (
              <Button
                label={t('cart.item.saveNext')}
                variant="outline"
                onPress={() => save(true)}
                style={styles.flex}
                testID="cart-item-save-next"
              />
            ) : null}
            <Button
              label={item ? t('cart.item.update') : t('cart.item.save')}
              onPress={() => save(false)}
              disabled={touched && !built.ok}
              style={styles.flex}
              testID="cart-item-save"
            />
          </View>
        </View>
      }
    >
      {lookingUp ? (
        <InfoNote text={t('cart.scan.lookingUp')} />
      ) : lookup && !item ? (
        lookup.found && lookup.name ? (
          <InfoNote
            tone="gold"
            text={`${t('cart.item.found', { name: lookup.name })}. ${t('cart.item.foundSource')}`}
          />
        ) : lookup.lookup !== 'ok' || !lookup.your_last ? (
          <InfoNote text={t('cart.scan.lookupFailed')} />
        ) : null
      ) : null}

      <TextField
        label={t('cart.item.name')}
        value={name}
        onChangeText={setName}
        placeholder={t('cart.item.namePh')}
        error={touched ? built.errors.name : null}
        maxLength={200}
        testID="cart-item-name"
      />
      <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
        {t('cart.item.unit')}
      </Text>
      <SegmentedControl options={unitOpts} value={unit} onChange={setUnit} />
      <Text style={[type.label, styles.qtyLabel, { color: colors.textMuted }]}>
        {`${t('cart.item.qty')} (${t(`cart.unit.${unit}` as StringKey)})`}
      </Text>
      <View style={styles.qtyRow}>
        <Pressable
          onPress={() => bumpQty(-1)}
          style={[styles.stepBtn, { borderColor: colors.hairlineGold, backgroundColor: colors.surface2 }]}
          accessibilityRole="button"
          accessibilityLabel={t('cart.item.qtyLess')}
          testID="cart-item-qty-dec"
        >
          <Text style={[styles.stepTxt, { color: colors.gold }]}>−</Text>
        </Pressable>
        <TextField
          value={qty}
          onChangeText={setQty}
          keyboardType="decimal-pad"
          error={touched ? built.errors.qty : null}
          style={styles.qtyField}
          testID="cart-item-qty"
        />
        <Pressable
          onPress={() => bumpQty(1)}
          style={[styles.stepBtn, { borderColor: colors.hairlineGold, backgroundColor: colors.surface2 }]}
          accessibilityRole="button"
          accessibilityLabel={t('cart.item.qtyMore')}
          testID="cart-item-qty-inc"
        >
          <Text style={[styles.stepTxt, { color: colors.gold }]}>+</Text>
        </Pressable>
      </View>

      {last && last.price_paise !== null ? (
        <View
          style={[styles.last, { backgroundColor: colors.goldMuted, borderColor: colors.hairlineGold }]}
        >
          <Text style={[type.small, styles.flex, { color: colors.goldLight }]}>
            {last.store
              ? t('cart.item.yourLastAt', { amount: money(last.price_paise, currency), store: last.store })
              : t('cart.item.yourLast', { amount: money(last.price_paise, currency) })}
          </Text>
          <Chip
            compact
            label={t('cart.item.useLast')}
            onPress={() => {
              setPrice(paiseToInput(last.price_paise!));
              setSource('last_price');
              if (last.unit !== 'pc' && unit === 'pc') {
                setUnit(last.unit);
              }
            }}
          />
        </View>
      ) : null}

      <TextField
        label={priceLabel}
        value={price}
        onChangeText={v => {
          setPrice(v);
          setSource('manual');
        }}
        placeholder={t('cart.item.pricePh')}
        keyboardType="decimal-pad"
        prefix={currency === 'INR' ? '₹' : currency}
        error={touched ? built.errors.price : null}
        hint={`${t('shop.item.selling')}. ${t('shop.item.sellingHint')}`}
        testID="cart-item-price"
      />
      <TextField
        label={t('shop.item.mrp')}
        value={mrp}
        onChangeText={setMrp}
        keyboardType="decimal-pad"
        prefix={currency === 'INR' ? '₹' : currency}
        error={touched ? built.errors.mrp : null}
        testID="cart-item-mrp"
      />
      {item?.receipt_total_paise != null ? (
        <InfoNote
          tone="gold"
          text={`${t('shop.tag.receipt')}: ${money(item.receipt_total_paise, currency)}`}
        />
      ) : null}
      <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
        {t('shop.item.offer')}
      </Text>
      <View style={styles.chips}>
        {OFFER_KINDS.map(o => (
          <Chip
            key={o.kind}
            label={t(o.key)}
            selected={offerKind === o.kind}
            onPress={() => {
              setOfferKind(o.kind);
              setOfferA('');
              setOfferB('');
            }}
          />
        ))}
      </View>
      {offerKind === 'percent' || offerKind === 'flat' ? (
        <TextField
          label={t(offerKind === 'percent' ? 'shop.offer.field.pct' : 'shop.offer.field.amount')}
          value={offerA}
          onChangeText={setOfferA}
          keyboardType="decimal-pad"
          testID="cart-item-offer-a"
        />
      ) : offerKind === 'buy_get' || offerKind === 'multi_price' || offerKind === 'qty_price' ? (
        <View style={styles.row}>
          <TextField
            label={t(
              offerKind === 'buy_get'
                ? 'shop.offer.field.buy'
                : offerKind === 'multi_price'
                  ? 'shop.offer.field.count'
                  : 'shop.offer.field.minQty',
            )}
            value={offerA}
            onChangeText={setOfferA}
            keyboardType="number-pad"
            style={styles.flex}
            testID="cart-item-offer-a"
          />
          <TextField
            label={t(
              offerKind === 'buy_get'
                ? 'shop.offer.field.get'
                : offerKind === 'multi_price'
                  ? 'shop.offer.field.price'
                  : 'shop.offer.field.each',
            )}
            value={offerB}
            onChangeText={setOfferB}
            keyboardType={offerKind === 'buy_get' ? 'number-pad' : 'decimal-pad'}
            prefix={offerKind === 'buy_get' ? undefined : currency === 'INR' ? '₹' : currency}
            style={styles.flex}
            testID="cart-item-offer-b"
          />
        </View>
      ) : null}
      {touched && built.errors.offer ? (
        <InfoNote tone="warning" text={built.errors.offer} />
      ) : null}
      {offerKind !== 'none' ? (
        <Pressable
          style={styles.switchRow}
          onPress={() => setOfferOk(v => !v)}
          accessibilityRole="switch"
          accessibilityState={{ checked: offerOk }}
          accessibilityLabel={t('shop.item.offerConfirm')}
          accessibilityHint={t('shop.item.offerConfirmHint')}
          testID="cart-item-offer-confirm"
        >
          <View style={styles.flex}>
            <Text style={[type.body, { color: colors.text }]}>{t('shop.item.offerConfirm')}</Text>
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {offerText ? `${offerText} · ` : ''}
              {t('shop.item.offerConfirmHint')}
            </Text>
          </View>
          <Switch
            value={offerOk}
            onValueChange={setOfferOk}
            trackColor={{ false: colors.surface3, true: colors.goldMuted }}
            thumbColor={offerOk ? colors.gold : colors.textMuted}
          />
        </Pressable>
      ) : null}
      {built.preview?.offer_status === 'not_met' ? (
        <InfoNote text={t('shop.item.offerNotMet')} />
      ) : null}
      {offerKind !== 'none' && disc.trim() ? (
        <InfoNote text={t('shop.item.offerNoDiscount')} />
      ) : null}
      {onPastPrices && name.trim() ? (
        <Button
          label={t('shop.pastPrices')}
          variant="ghost"
          onPress={() => onPastPrices(srcBarcode, name.trim())}
          accessibilityHint={t('shop.pastPricesHint')}
          testID="cart-item-past-prices"
        />
      ) : null}
      {reading && !reading.mrp_paise && !reading.price_paise ? (
        <InfoNote tone="warning" text={t('cart.scan.noPrice')} />
      ) : null}
      {reading?.suggestions.length ? (
        <View>
          <Text style={[type.caption, { color: colors.textMuted }]}>{t('cart.item.suggest')}</Text>
          <View style={styles.chips}>
            {reading.suggestions.map(p => (
              <Chip
                key={p}
                compact
                label={money(p, currency)}
                accessibilityLabel={t('cart.item.suggestA11y', { amount: money(p, currency) })}
                onPress={() => {
                  setPrice(paiseToInput(p));
                  setSource('shelf_scan');
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
      {canScan && onScanPrice ? (
        <BigActionButton
          label={t('cart.item.scanMrp')}
          glyph="📷"
          variant="secondary"
          onPress={onScanPrice}
          style={styles.scanBtn}
          testID="cart-item-scan-price"
        />
      ) : null}
      <MoreOptions
        label={t('cart.item.more')}
        initiallyOpen={hasAdvanced}
        testID="cart-item-more"
      >
      <TextField
        label={t('cart.item.brand')}
        value={brand}
        onChangeText={setBrand}
        maxLength={200}
      />
      <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
        {t('cart.item.discount')}
      </Text>
      <SegmentedControl
        options={[
          { value: 'amt', label: t('cart.item.discountAmt') },
          { value: 'pct', label: t('cart.item.discountPct') },
        ]}
        value={discMode}
        onChange={v => setDiscMode(v as 'amt' | 'pct')}
      />
      <TextField
        value={disc}
        onChangeText={setDisc}
        keyboardType="decimal-pad"
        error={touched ? built.errors.disc : null}
        style={styles.mtSm}
      />
      <Pressable
        style={styles.switchRow}
        onPress={() => setTaxIncl(v => !v)}
        accessibilityRole="switch"
        accessibilityState={{ checked: taxIncl }}
        accessibilityLabel={t('cart.item.taxIncl')}
      >
        <View style={styles.flex}>
          <Text style={[type.body, { color: colors.text }]}>{t('cart.item.taxIncl')}</Text>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {t('cart.item.taxInclSub')}
          </Text>
        </View>
        <Switch
          value={taxIncl}
          onValueChange={setTaxIncl}
          trackColor={{ false: colors.surface3, true: colors.goldMuted }}
          thumbColor={taxIncl ? colors.gold : colors.textMuted}
        />
      </Pressable>
      {!taxIncl ? (
        <View>
          <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
            {t('cart.item.gst')}
          </Text>
          <View style={styles.chips}>
            {GST_CHOICES.map(g => (
              <Chip key={g} label={`${g / 100}%`} selected={gst === g} onPress={() => setGst(g)} />
            ))}
          </View>
        </View>
      ) : null}
      {built.preview && built.preview.tax_paise > 0 ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('cart.addedTax', { amount: money(built.preview.tax_paise, currency) })}
        </Text>
      ) : built.preview && built.preview.included_tax_paise > 0 ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('cart.inclTax', { amount: money(built.preview.included_tax_paise, currency) })}
        </Text>
      ) : null}
      </MoreOptions>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  label: { marginBottom: spacing.sm },
  qtyLabel: { marginTop: spacing.lg, marginBottom: spacing.sm },
  qtyRow: { flexDirection: 'row', alignItems: 'flex-start' },
  qtyField: { flex: 1, marginHorizontal: spacing.sm, marginBottom: spacing.md },
  stepBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTxt: { fontSize: 28, lineHeight: 32, fontWeight: '700' },
  last: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.sm },
  scanBtn: { marginBottom: spacing.sm },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH + 12,
    marginVertical: spacing.sm,
    gap: spacing.md,
  },
  mtSm: { marginTop: spacing.sm },
  note: { marginBottom: spacing.sm },
});
