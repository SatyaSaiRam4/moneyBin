import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Cart, ProductLookup } from '../../api/cartTypes';
import {
  Badge,
  BigActionButton,
  Button,
  ErrorState,
  Icon,
  InfoNote,
  LoadingSkeleton,
  PlainEmptyState,
  Screen,
  Sheet,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import {
  smartScan,
  ScanError,
  type BatchScanLabels,
  type ScanLabels,
} from '../../native/smartScan';
import {
  cartStore,
  cartTotals,
  productKey,
  type LocalCart,
  type LocalItem,
  type NewItem,
} from '../../services/cartStore';
import { useLocalCart } from '../../services/useCartSync';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { classifyScan, ScanGate, type BarcodeFormat, type ScanKind } from '../../utils/barcode';
import { batchToRows, type BatchRow } from '../../utils/batchItems';
import { formatQty, isValidItem, line, stepQty, type LineResult } from '../../utils/cartMath';
import type { MrpReading } from '../../utils/mrpParse';
import { ConfirmSheet } from '../shared/Pickers';
import { BudgetBar, CartAmount, budgetColor, useMoney } from './CartWidgets';
import { BillSheet, FinishSheet } from './FinishSheet';
import { ItemSheet, type ItemDraft } from './ItemSheet';
import { BatchReviewSheet, BillOffersSheet, offerText } from './ShopSheets';

/** Line maths that never throws (invalid items show as needing a price). */
function lineInfo(item: LocalItem): LineResult | null {
  return isValidItem(item) ? line(item) : null;
}

// ---------------- item row (memoised; grows with the font size) ----------------
interface RowProps {
  item: LocalItem;
  currency: string;
  readOnly: boolean;
  onEdit: (id: string) => void;
  onStep: (id: string, dir: 1 | -1) => void;
}

const ItemRow = memo(function ItemRowImpl({ item, currency, readOnly, onEdit, onStep }: RowProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  const ln = lineInfo(item);
  const total = ln?.line_total_paise ?? 0;
  const qty = formatQty(item.qty_milli, item.unit);
  const priced = !!ln?.priced;
  const shownPrice = item.unit_price_paise ?? item.mrp_paise;
  const per = t(`cart.per.${item.unit}` as StringKey);
  const sub =
    priced && shownPrice !== null && ln?.price_source !== 'receipt'
      ? `${item.unit === 'pc' ? `${qty} × ` : `${qty} · `}${money(shownPrice, currency)}${
          item.unit === 'pc' ? '' : per
        }`
      : qty;
  const tag = !priced
    ? t('cart.needsPrice')
    : ln?.price_source === 'receipt'
      ? t('shop.tag.receipt')
      : ln?.estimate
        ? t('shop.tag.estimate')
        : item.price_source && item.price_source !== 'manual'
          ? t(`cart.src.${item.price_source}` as StringKey)
          : null;
  const warnTag = !priced || !!ln?.estimate;
  const offerLine = item.offer
    ? ln?.offer_status === 'needs_confirm'
      ? t('shop.tag.offerCheck', { offer: offerText(t, item.offer) })
      : ln?.offer_status === 'not_met'
        ? t('shop.tag.offerNotMet', { offer: offerText(t, item.offer) })
        : ln?.offer_status === 'applied'
          ? t('shop.tag.offer', { offer: offerText(t, item.offer) })
          : null
    : null;
  const saved = ln && ln.savings_vs_mrp_paise > 0 ? ln.savings_vs_mrp_paise : 0;
  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.rowTop, pressed && styles.pressed]}
        onPress={() => onEdit(item.id)}
        accessibilityRole="button"
        accessibilityLabel={t('cart.itemA11y', {
          name: item.name,
          qty,
          amount: priced ? money(total, currency) : t('cart.needsPrice'),
        })}
        accessibilityHint={readOnly ? undefined : t('cart.itemHint')}
        testID={`cart-row-${item.id}`}
      >
        <View style={styles.rowMain}>
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.sub}>{sub}</Text>
          {tag ? (
            <Text style={[styles.tag, { color: warnTag ? colors.warning : colors.gold }]}>
              {warnTag ? `⚠ ${tag}` : tag}
            </Text>
          ) : null}
          {offerLine ? (
            <Text
              style={[
                styles.tag,
                { color: ln?.offer_status === 'applied' ? colors.gold : colors.warning },
              ]}
            >
              {offerLine}
            </Text>
          ) : null}
          {saved ? (
            <Text style={[styles.tag, { color: colors.gold }]}>
              {t('shop.tag.saved', { amount: money(saved, currency) })}
            </Text>
          ) : null}
        </View>
        <View style={styles.amount}>
          {priced ? (
            <CartAmount paise={total} currency={currency} style={type.amount} />
          ) : (
            <Text style={[type.body, { color: colors.warning }]}>—</Text>
          )}
          {!readOnly ? <Text style={styles.editHint}>{t('cart.tapToEdit')}</Text> : null}
        </View>
      </Pressable>
      {!readOnly ? (
        <View style={styles.stepper}>
          <Pressable
            onPress={() => onStep(item.id, -1)}
            style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('cart.qty.dec', { name: item.name })}
            testID={`cart-dec-${item.id}`}
          >
            <Text style={styles.stepTxt}>−</Text>
          </Pressable>
          <Text
            style={styles.qty}
            accessibilityLabel={t('cart.qty.now', { qty })}
            accessibilityLiveRegion="polite"
          >
            {qty}
          </Text>
          <Pressable
            onPress={() => onStep(item.id, 1)}
            style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('cart.qty.inc', { name: item.name })}
            testID={`cart-inc-${item.id}`}
          >
            <Text style={styles.stepTxt}>+</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

// ---------------- screen ----------------
export function CartScreen({ params }: ScreenProps<'CartSession'>) {
  const local = useLocalCart(params.id);
  const { api } = useSession();
  if (local && local.status === 'active') {
    return <ActiveCart cart={local} startScan={!!params.startScan} />;
  }
  if (!api) {
    return null;
  }
  return <FinishedCart id={params.id} local={local} />;
}

type QrInfo = Exclude<ScanKind, { kind: 'product' } | { kind: 'invalid' }>;

function ActiveCart({ cart, startScan }: { cart: LocalCart; startScan: boolean }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { show } = useToast();
  const nav = useNav();
  const { api } = useSession();
  const insets = useSafeAreaInsets();
  const money = useMoney();
  const gate = useRef(new ScanGate(3000));
  const currency = cart.currency;
  const items = useMemo(() => cart.items.filter(i => !i.deleted), [cart.items]);
  const totals = useMemo(() => cartTotals(cart), [cart]);

  const [editing, setEditing] = useState<LocalItem | null>(null);
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [lookup, setLookup] = useState<ProductLookup | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [reading, setReading] = useState<MrpReading | null>(null);
  const [again, setAgain] = useState<{ item: LocalItem; draft: ItemDraft } | null>(null);
  const [qr, setQr] = useState<QrInfo | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [billCart, setBillCart] = useState<Cart | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [batchRows, setBatchRows] = useState<BatchRow[] | null>(null);
  const [billOffersOpen, setBillOffersOpen] = useState(false);
  const sheetOpen = !!editing || !!draft;
  const canScan = smartScan.isSupported();

  const labels: ScanLabels = useMemo(
    () => ({
      title: t('cart.scan.title'),
      barcode: t('cart.scan.barcode'),
      mrp: t('cart.scan.mrp'),
      hintBarcode: t('cart.scan.hintBarcode'),
      hintMrp: t('cart.scan.hintMrp'),
      capture: t('cart.scan.capture'),
      torch: t('cart.scan.torch'),
      close: t('cart.scan.close'),
      permissionDenied: t('cart.scan.permDenied'),
    }),
    [t],
  );

  const batchLabels: BatchScanLabels = useMemo(
    () => ({
      titleBatch: t('shop.batch.title'),
      hintBatch: t('shop.batch.hint'),
      cancel: t('shop.batch.cancel'),
      done: t('shop.batch.done'),
      readLabel: t('shop.batch.readLabel'),
      readingLabel: t('shop.batch.readingLabel'),
      labelAdded: t('shop.batch.labelAdded'),
      labelFailed: t('shop.batch.labelFailed'),
      remove: t('shop.batch.remove'),
      oneMore: t('shop.batch.oneMore'),
      emptyTray: t('shop.batch.emptyTray'),
      added: t('shop.batch.added'),
      torch: t('shop.batch.torch'),
      permissionDenied: t('cart.scan.permDenied'),
    }),
    [t],
  );

  const closeSheet = () => {
    setEditing(null);
    setDraft(null);
    setLookup(null);
    setReading(null);
    setLookingUp(false);
  };

  // ----- product identification (local memory first, then the backend proxy) -----
  const openFromBarcode = useCallback(
    (code: string, format: BarcodeFormat) => {
      const mine = cartStore.product(code);
      setReading(null);
      setEditing(null);
      setDraft({
        name: mine?.name,
        brand: mine?.brand,
        barcode: code,
        barcode_format: format,
        unit: mine?.unit ?? 'pc',
        qty_milli: 1000,
        unit_price_paise: mine?.last_price_paise ?? null,
        mrp_paise: mine?.last_mrp_paise ?? null,
        price_source: mine?.last_price_paise != null ? 'last_price' : null,
      });
      setLookup(
        mine
          ? {
              barcode: code,
              scanned: code,
              lookup: 'disabled',
              found: false,
              name: null,
              brand: null,
              quantity: null,
              image_url: null,
              source: null,
              your_last: {
                name: mine.name,
                brand: mine.brand,
                unit: mine.unit,
                price_paise: mine.last_price_paise,
                mrp_paise: mine.last_mrp_paise,
                store: mine.last_store,
                at: mine.last_seen_at,
              },
            }
          : null,
      );
      if (!api || mine) {
        return; // offline / already known: no network needed
      }
      setLookingUp(true);
      api
        .lookupProduct(code, format)
        .then(r => setLookup(r))
        .catch(() =>
          setLookup({
            barcode: code,
            scanned: code,
            lookup: 'unavailable',
            found: false,
            name: null,
            brand: null,
            quantity: null,
            image_url: null,
            source: null,
            your_last: null,
          }),
        )
        .finally(() => setLookingUp(false));
    },
    [api],
  );

  const handleCode = useCallback(
    (value: string, format: BarcodeFormat) => {
      const kind = classifyScan(value, format);
      if (kind.kind === 'invalid') {
        show({ message: t('cart.scan.badCode'), tone: 'error' });
        return;
      }
      if (kind.kind !== 'product') {
        setQr(kind);
        return;
      }
      if (gate.current.check(kind.gtin) === 'ignore') {
        show({ message: t('cart.scan.duplicate') });
        return;
      }
      const existing = cartStore.findByBarcode(cart.id, kind.gtin);
      if (existing) {
        setAgain({ item: existing, draft: { barcode: kind.gtin, barcode_format: format } });
        return;
      }
      openFromBarcode(kind.gtin, format);
    },
    [cart.id, openFromBarcode, show, t],
  );

  const applyReading = (r: MrpReading) => {
    if (!r.mrp_paise && !r.price_paise) {
      show({ message: t('cart.scan.noPrice') });
    } else {
      const p = r.price_paise ?? r.mrp_paise!;
      show({ message: t('cart.scan.priceRead', { amount: money(p, currency) }) });
    }
    setReading(r);
    if (!editing && !draft) {
      setDraft({ name: '', unit: r.net_qty?.unit === 'pc' ? 'pc' : 'pc' });
    }
  };

  const runScan = useCallback(
    async (mode: 'barcode' | 'mrp') => {
      if (!canScan) {
        show({ message: t('cart.scan.unavailable') });
        if (!sheetOpen) {
          setDraft({});
        }
        return;
      }
      try {
        const granted = await smartScan.ensureCameraPermission({
          title: t('cart.scan.permTitle'),
          message: t('cart.scan.permBody'),
          ok: t('common.continue'),
          cancel: t('common.cancel'),
        });
        if (!granted) {
          show({
            message: t('cart.scan.permDenied'),
            actionLabel: t('cart.scan.fromPhoto'),
            onAction: async () => {
              const r = await smartScan.fromPhoto(mode).catch(() => null);
              if (r?.kind === 'barcode') {
                if (r.codes.length) {
                  handleCode(r.codes[0].value, r.codes[0].format);
                } else {
                  show({ message: t('cart.scan.noCode') });
                }
              } else if (r?.kind === 'mrp') {
                applyReading(r.reading);
              }
            },
            durationMs: 6000,
          });
          return;
        }
        const res = await smartScan.scan(mode, labels, !sheetOpen);
        if (!res) {
          return;
        }
        if (res.kind === 'photo') {
          applyReading(await smartScan.readPrice(res.uri));
        } else {
          handleCode(res.value, res.format);
        }
      } catch (e) {
        const code = e instanceof ScanError ? e.code : 'FAILED';
        if (code === 'NO_CAMERA' || code === 'UNSUPPORTED') {
          show({ message: t('cart.scan.unavailable') });
        } else if (code === 'PERMISSION_DENIED') {
          show({ message: t('cart.scan.permDenied') });
        } else {
          show({ message: t('cart.scan.failed', { msg: errorMessage(e) }), tone: 'error' });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canScan, handleCode, labels, sheetOpen, show, t],
  );

  /** "Scan products": the camera stays open; everything scanned comes back at once to be checked. */
  const runBatch = useCallback(async () => {
    if (!canScan) {
      runScan('barcode');
      return;
    }
    try {
      const granted = await smartScan.ensureCameraPermission({
        title: t('cart.scan.permTitle'),
        message: t('cart.scan.permBody'),
        ok: t('common.continue'),
        cancel: t('common.cancel'),
      });
      if (!granted) {
        runScan('barcode'); // shows the photo fallback
        return;
      }
      const entries = await smartScan.scanBatch(batchLabels);
      if (!entries) {
        return;
      }
      const valid = entries.filter(
        e => e.kind === 'label' || classifyScan(e.value, e.format).kind === 'product',
      );
      setBatchRows(
        batchToRows(valid, code => {
          const p = cartStore.product(code);
          return p ? { name: p.name, unit: p.unit, last_price_paise: p.last_price_paise } : null;
        }),
      );
    } catch (e) {
      const code = e instanceof ScanError ? e.code : 'FAILED';
      if (code === 'UNSUPPORTED' || code === 'NO_CAMERA') {
        runScan('barcode');
      } else {
        show({ message: t('cart.scan.failed', { msg: errorMessage(e) }), tone: 'error' });
      }
    }
  }, [batchLabels, canScan, runScan, show, t]);

  const addBatch = (rows: BatchRow[]) => {
    const added: string[] = [];
    for (const r of rows) {
      const it = cartStore.addItem(cart.id, {
        name: r.name ?? (r.barcode ? t('shop.batch.unknown', { code: r.barcode }) : t('cart.noStore')),
        barcode: r.barcode,
        barcode_format: r.format,
        unit: r.unit,
        qty_milli: r.unit === 'pc' ? r.count * 1000 : 1000,
        unit_price_paise: r.unit_price_paise,
        mrp_paise: r.mrp_paise,
        price_source: r.unit_price_paise === null ? null : r.price_source,
        offer: r.offer,
      });
      if (r.barcode) {
        gate.current.check(r.barcode);
      }
      added.push(it.id);
    }
    setBatchRows(null);
    const n = added.length;
    show({
      message: n === 1 ? t('shop.batch.addedToast.one') : t('shop.batch.addedToast.other', { n }),
      actionLabel: t('cart.undo'),
      onAction: () => added.forEach(id => cartStore.deleteItem(cart.id, id)),
      durationMs: 6000,
    });
  };

  const started = useRef(false);
  useEffect(() => {
    if (startScan && !started.current) {
      started.current = true;
      if (canScan) {
        runBatch();
      }
    }
  }, [startScan, canScan, runBatch]);

  const save = (value: NewItem, opts: { next: boolean }) => {
    if (editing) {
      cartStore.updateItem(cart.id, editing.id, value);
    } else {
      cartStore.addItem(cart.id, value);
      if (value.barcode) {
        gate.current.check(value.barcode);
      }
    }
    closeSheet();
    if (opts.next) {
      setTimeout(() => runScan('barcode'), 250);
    }
  };

  const remove = (it: LocalItem) => {
    const undo = cartStore.deleteItem(cart.id, it.id);
    closeSheet();
    show({
      message: t('cart.deleted', { name: it.name }),
      actionLabel: t('cart.undo'),
      onAction: undo,
      durationMs: 6000,
    });
  };

  const onEdit = useCallback(
    (id: string) => {
      const it = cartStore.get(cart.id)?.items.find(i => i.id === id) ?? null;
      setDraft(null);
      setLookup(null);
      setReading(null);
      setEditing(it);
    },
    [cart.id],
  );
  const onStep = useCallback(
    (id: string, dir: 1 | -1) => {
      const it = cartStore.get(cart.id)?.items.find(i => i.id === id);
      if (!it) {
        return;
      }
      const step = it.unit === 'pc' ? 1000 : 50;
      if (dir === -1 && it.qty_milli <= step) {
        // stepping below one removes the line (with Undo)
        const undo = cartStore.deleteItem(cart.id, id);
        show({
          message: t('cart.deleted', { name: it.name }),
          actionLabel: t('cart.undo'),
          onAction: undo,
          durationMs: 6000,
        });
        return;
      }
      cartStore.updateItem(cart.id, id, { qty_milli: stepQty(it.qty_milli, it.unit, dir) });
    },
    [cart.id, show, t],
  );

  const renderItem = useCallback(
    ({ item }: { item: LocalItem }) => (
      <ItemRow item={item} currency={currency} readOnly={false} onEdit={onEdit} onStep={onStep} />
    ),
    [currency, onEdit, onStep],
  );

  const state = totals.budget_state;
  const remaining = totals.remaining_budget_paise;

  return (
    <Screen
      back
      title={cart.store_name ?? t('cart.noStore')}
      eyebrow={t('cart.status.active')}
      subtitle={t('cart.session.sub')}
      guide={{
        key: 'cart',
        title: t('cart.guide.title'),
        steps: [
          { glyph: '📷', text: t('cart.guide.1') },
          { glyph: '🧮', text: t('cart.guide.2') },
          { glyph: '✅', text: t('cart.guide.3') },
        ],
      }}
      scroll={false}
      tabBarSpace={false}
      right={
        <Pressable
          onPress={() => setConfirmCancel(true)}
          accessibilityRole="button"
          accessibilityLabel={t('cart.menu.cancel')}
          style={({ pressed }) => [styles.textBtn, pressed && styles.pressed]}
          testID="cart-cancel"
        >
          <Icon name="close" size={14} color={colors.text} />
          <Text style={styles.textBtnLabel}>{t('cart.menu.cancel')}</Text>
        </Pressable>
      }
    >
      {cart.lastError ? (
        <View style={styles.pad}>
          <InfoNote tone="warning" text={t('cart.syncError', { msg: cart.lastError })} />
        </View>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={keyOf}
        renderItem={renderItem}
        initialNumToRender={12}
        maxToRenderPerBatch={20}
        windowSize={9}
        removeClippedSubviews
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.moreWays}>
            <BigActionButton
              glyph="🎙"
              label={t('shop.cart.speak')}
              hint={t('shop.cart.speakHint')}
              variant="secondary"
              onPress={() => nav.push('ShopVoice', { cartId: cart.id })}
              style={[styles.flex, styles.mr]}
              testID="cart-speak"
            />
            <BigActionButton
              glyph="🏷"
              label={t('shop.cart.billDiscounts')}
              variant="secondary"
              onPress={() => setBillOffersOpen(true)}
              style={styles.flex}
              testID="cart-bill-offers"
            />
          </View>
        }
        ListEmptyComponent={
          <PlainEmptyState
            glyph="🛒"
            title={t('cart.emptyTitle')}
            body={t('cart.emptyBody')}
          />
        }
        testID="cart-list"
      />
      <View
        style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}
        testID="cart-bar"
      >
        {totals.unpriced_count ? (
          <Text style={[type.small, styles.unpriced, { color: colors.warning }]}>
            ⚠{' '}
            {totals.unpriced_count === 1
              ? t('cart.unpriced.one')
              : t('cart.unpriced.other', { n: totals.unpriced_count })}
          </Text>
        ) : null}
        {totals.is_estimate ? (
          <Text style={[type.small, styles.unpriced, { color: colors.warning }]} testID="cart-bar-estimate">
            ⚠ {t('shop.bar.estimate')}
          </Text>
        ) : null}
        {totals.needs_confirm_count ? (
          <Text style={[type.small, styles.unpriced, { color: colors.warning }]}>
            {totals.needs_confirm_count === 1
              ? t('shop.bar.offers.one')
              : t('shop.bar.offers.other', { n: totals.needs_confirm_count })}
          </Text>
        ) : null}
        {totals.savings_vs_mrp_paise > 0 || totals.bill_discount_paise > 0 ? (
          <Text style={[type.small, styles.unpriced, { color: colors.gold }]} testID="cart-bar-savings">
            {[
              totals.savings_vs_mrp_paise > 0
                ? t('shop.bar.savings', { amount: money(totals.savings_vs_mrp_paise, currency) })
                : null,
              totals.bill_discount_paise > 0
                ? t('shop.bar.billDiscount', { amount: money(totals.bill_discount_paise, currency) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        <View style={styles.barRow}>
          <View style={styles.flex}>
            <Text style={styles.barLabel}>{t('cart.bar.total')}</Text>
            <View testID="cart-bar-total">
              <CartAmount paise={totals.total_paise} currency={currency} style={type.amountLarge} />
            </View>
            <Text style={styles.barSmall} testID="cart-bar-qty">
              {itemCountLabel(t, totals.piece_count + totals.weighted_count)}
            </Text>
          </View>
          <View style={styles.barRight}>
            <Text style={styles.barLabel}>
              {remaining === null
                ? t('cart.bar.noBudget')
                : remaining < 0
                ? t('cart.bar.over')
                : t('cart.bar.left')}
            </Text>
            {remaining !== null ? (
              <View testID="cart-bar-left">
                <CartAmount
                  paise={Math.abs(remaining)}
                  currency={currency}
                  style={{ ...type.amount, color: budgetColor(colors, state) }}
                />
              </View>
            ) : null}
          </View>
        </View>
        <BudgetBar totals={totals} warnPercent={cart.warn_percent} currency={currency} compact />
        <BigActionButton
          label={t('cart.scan')}
          glyph="📷"
          onPress={() => (canScan ? runBatch() : runScan('barcode'))}
          style={styles.mtSm}
          testID="cart-scan"
        />
        <View style={styles.actions}>
          <BigActionButton
            label={t('cart.addManual')}
            glyph="✍️"
            variant="secondary"
            onPress={() => {
              setEditing(null);
              setLookup(null);
              setReading(null);
              setDraft({});
            }}
            style={[styles.flex, styles.mr]}
            testID="cart-add-manual"
          />
          <BigActionButton
            label={t('cart.finish')}
            glyph="✅"
            variant="secondary"
            onPress={() => {
              if (!items.length) {
                show({ message: t('cart.finish.empty') });
                return;
              }
              setFinishing(true);
            }}
            style={styles.flex}
            testID="cart-finish"
          />
        </View>
      </View>

      <ItemSheet
        visible={sheetOpen}
        onClose={closeSheet}
        currency={currency}
        item={editing}
        draft={draft}
        lookup={lookup}
        lookingUp={lookingUp}
        reading={reading}
        canScan={canScan}
        onScanPrice={() => runScan('mrp')}
        onSave={save}
        onRemove={editing ? () => remove(editing) : undefined}
        onPastPrices={(barcode, name) => {
          closeSheet();
          nav.push('CartPrices', { key: productKey(barcode, name) });
        }}
      />

      <BatchReviewSheet
        rows={batchRows}
        currency={currency}
        onClose={() => setBatchRows(null)}
        onAdd={addBatch}
      />
      <BillOffersSheet
        visible={billOffersOpen}
        cart={cart}
        totals={totals}
        onClose={() => setBillOffersOpen(false)}
        onChange={offers => cartStore.updateCart(cart.id, { bill_offers: offers })}
      />

      <Sheet
        visible={!!again}
        onClose={() => setAgain(null)}
        title={again ? t('cart.scan.again.title', { name: again.item.name }) : ''}
        subtitle={t('cart.scan.again.body')}
      >
        {again && again.item.unit === 'pc' ? (
          <BigActionButton
            glyph="＋"
            label={t('cart.scan.again.plusOne', {
              n: Math.floor(again.item.qty_milli / 1000) + 1,
            })}
            onPress={() => {
              cartStore.updateItem(cart.id, again.item.id, {
                qty_milli: again.item.qty_milli + 1000,
              });
              setAgain(null);
            }}
            testID="cart-again-plus"
          />
        ) : null}
        <BigActionButton
          glyph="➕"
          label={t('cart.scan.again.separate')}
          variant="secondary"
          onPress={() => {
            const a = again!;
            setAgain(null);
            openFromBarcode(a.draft.barcode!, a.draft.barcode_format ?? 'ean_13');
          }}
          style={styles.mtSm}
          testID="cart-again-separate"
        />
      </Sheet>

      <QrSheet
        info={qr}
        onClose={() => setQr(null)}
        onUseStore={name => {
          cartStore.updateCart(cart.id, { store_name: name });
          setQr(null);
        }}
        onAddWithCode={code => {
          setQr(null);
          setDraft({ barcode: code, barcode_format: 'code_128' });
        }}
      />

      <ConfirmSheet
        visible={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title={t('cart.cancelTitle')}
        body={t('cart.cancelBody')}
        confirmLabel={t('cart.menu.cancel')}
        danger
        onConfirm={() => {
          setConfirmCancel(false);
          cartStore.setStatus(cart.id, 'cancelled');
          show({ message: t('cart.cancelled') });
          if (api) {
            cartStore.flush(api).catch(() => undefined);
          }
          nav.pop();
        }}
      />

      <FinishSheet
        visible={finishing}
        cartId={cart.id}
        onClose={() => setFinishing(false)}
        onDone={(c, message) => {
          setFinishing(false);
          setDoneMessage(message);
          setBillCart(c);
        }}
      />
      <BillSheet
        visible={!!billCart}
        cart={billCart}
        doneMessage={doneMessage}
        onClose={() => {
          setBillCart(null);
          nav.pop();
        }}
      />
    </Screen>
  );
}

const keyOf = (i: LocalItem) => i.id;

function itemCountLabel(t: (k: StringKey, v?: Record<string, string | number>) => string, n: number) {
  return n === 1 ? t('cart.items.one', { n }) : t('cart.items.other', { n });
}

function QrSheet({
  info,
  onClose,
  onUseStore,
  onAddWithCode,
}: {
  info: QrInfo | null;
  onClose: () => void;
  onUseStore: (name: string) => void;
  onAddWithCode: (code: string) => void;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  if (!info) {
    return null;
  }
  const title =
    info.kind === 'upi'
      ? t('cart.qr.upiTitle')
      : info.kind === 'url'
      ? t('cart.qr.urlTitle')
      : info.kind === 'code'
      ? t('cart.qr.codeTitle')
      : t('cart.qr.textTitle');
  return (
    <Sheet visible onClose={onClose} title={title}>
      {info.kind === 'upi' ? (
        <>
          <InfoNote tone="warning" text={t('cart.qr.upiBody')} />
          {info.payeeName ? (
            <>
              <Text style={[type.body, { color: colors.text }]}>
                {t('cart.qr.payee', { name: info.payeeName })}
              </Text>
              <Button
                label={t('cart.qr.useStore', { name: info.payeeName })}
                variant="outline"
                size="sm"
                onPress={() => onUseStore(info.payeeName!)}
                style={{ marginTop: spacing.md }}
              />
            </>
          ) : null}
        </>
      ) : info.kind === 'url' ? (
        <InfoNote tone="warning" text={t('cart.qr.urlBody', { host: info.host ?? '?' })} />
      ) : (
        <>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {info.kind === 'code' ? t('cart.qr.codeBody') : t('cart.qr.textBody')}
          </Text>
          <Text
            style={[type.body, { color: colors.text, marginVertical: spacing.md }]}
            numberOfLines={4}
            selectable
          >
            {info.raw.slice(0, 300)}
          </Text>
          {info.kind === 'code' ? (
            <Button label={t('cart.qr.addAsItem')} size="sm" onPress={() => onAddWithCode(info.raw)} />
          ) : null}
        </>
      )}
      <Button label={t('common.close')} variant="ghost" onPress={onClose} style={{ marginTop: spacing.md }} />
    </Sheet>
  );
}

/** A finished / cancelled trip, read from the server (or a cancelled cart still on the phone). */
function FinishedCart({ id, local }: { id: string; local?: LocalCart }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = usePrefs();
  const nav = useNav();
  const mutate = useMutate();
  const { show } = useToast();
  const money = useMoney();
  const q = useQuery(a => a.getCart(id), [id]);
  const [bill, setBill] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const noop = useCallback(() => undefined, []);
  const cart = q.data;

  if (q.loading) {
    return (
      <Screen back title={t('cart.title')}>
        <LoadingSkeleton rows={6} />
      </Screen>
    );
  }
  if (!cart) {
    return (
      <Screen back title={t('cart.title')}>
        {local ? (
          <InfoNote text={t('cart.readOnlyCancelled')} />
        ) : (
          <ErrorState error={q.error ?? new Error(t('cart.notFound'))} onRetry={q.reload} />
        )}
      </Screen>
    );
  }
  const items = cart.items ?? [];
  return (
    <Screen
      back
      title={cart.store_name ?? t('cart.noStore')}
      eyebrow={t(`cart.status.${cart.status}` as StringKey)}
      scroll={false}
      tabBarSpace={false}
    >
      <View style={styles.pad}>
        <InfoNote
          text={cart.status === 'cancelled' ? t('cart.readOnlyCancelled') : t('cart.readOnly')}
        />
        <View style={styles.barRow}>
          <View>
            <Text style={styles.barLabel}>{t('cart.estimate')}</Text>
            <CartAmount paise={cart.estimated_total_paise} currency={cart.currency} style={type.amount} />
          </View>
          <View style={styles.barRight}>
            {cart.payment ? (
              <Badge
                tone="in"
                label={t('cart.paid', { amount: money(cart.payment.amount_paise, cart.currency) })}
              />
            ) : (
              <Text style={[type.small, { color: colors.textMuted }]}>
                {cart.status === 'completed' ? t('cart.notLinked') : ''}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.mb}>
          {cart.status === 'completed' ? (
            <BigActionButton
              label={t('cart.bill.title')}
              hint={t('cart.bill.hint')}
              glyph="🧾"
              onPress={() => setBill(true)}
              style={styles.mtSm}
              testID="cart-bill"
            />
          ) : (
            <BigActionButton
              label={t('cart.resume')}
              glyph="🛒"
              style={styles.mtSm}
              testID="cart-resume"
              onPress={async () => {
                const c = await mutate(a => a.resumeCart(id));
                if (c) {
                  // the resume response has no items; fetch the full cart before adopting it
                  const full = await mutate(a => a.getCart(id));
                  cartStore.adopt(full ?? c);
                  show({ message: t('cart.resumed') });
                }
              }}
            />
          )}
          <Button
            label={`🗑  ${t('cart.remove')}`}
            variant="ghost"
            onPress={() => setConfirmRemove(true)}
            style={styles.mtSm}
            testID="cart-remove"
          />
        </View>
      </View>
      <FlatList
        data={items}
        keyExtractor={keyOf}
        renderItem={({ item }) => (
          <ItemRow item={item} currency={cart.currency} readOnly onEdit={noop} onStep={noop} />
        )}
        contentContainerStyle={styles.listContent}
      />
      <BillSheet
        visible={bill}
        cart={cart}
        onClose={() => {
          setBill(false);
          q.refetch();
        }}
      />
      <ConfirmSheet
        visible={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={t('cart.removeTitle')}
        body={t('cart.removeBody')}
        confirmLabel={t('cart.remove')}
        danger
        onConfirm={async () => {
          setConfirmRemove(false);
          await mutate(a => a.deleteCart(id), { success: t('cart.removed') });
          cartStore.forget(id);
          nav.pop();
        }}
      />
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pad: { paddingHorizontal: spacing.xl },
    mb: { marginBottom: spacing.md },
    mr: { marginRight: spacing.sm },
    moreWays: { flexDirection: 'row', marginBottom: spacing.md },
    mtSm: { marginTop: spacing.sm },
    pressed: { opacity: 0.7 },
    listContent: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
    textBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH - 8,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
    },
    textBtnLabel: { ...type.small, fontWeight: '600', color: c.text, marginLeft: spacing.xs },
    row: {
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    rowTop: { flexDirection: 'row', alignItems: 'flex-start', minHeight: MIN_TOUCH },
    rowMain: { flex: 1, paddingRight: spacing.sm },
    name: { ...type.bodyStrong, fontSize: 18, color: c.text },
    sub: { ...type.small, color: c.textMuted, marginTop: 2 },
    tag: { ...type.small, fontWeight: '600', marginTop: 2 },
    amount: { minWidth: 80, alignItems: 'flex-end' },
    editHint: { ...type.caption, color: c.textMuted, marginTop: 2 },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.sm,
    },
    stepBtn: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.surface2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepTxt: { fontSize: 28, lineHeight: 32, fontWeight: '700', color: c.gold },
    qty: {
      ...type.amount,
      fontSize: 22,
      lineHeight: 28,
      color: c.text,
      minWidth: 84,
      textAlign: 'center',
      paddingHorizontal: spacing.sm,
    },
    bar: {
      borderTopWidth: 1,
      borderTopColor: c.hairlineGold,
      backgroundColor: c.surface,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
    },
    unpriced: { marginBottom: spacing.xs },
    barRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
    barRight: { alignItems: 'flex-end', marginLeft: spacing.md },
    barLabel: { ...type.label, color: c.textMuted },
    barSmall: { ...type.small, color: c.textMuted },
    actions: { flexDirection: 'row', marginTop: spacing.sm },
  });
