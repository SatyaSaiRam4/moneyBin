/**
 * Smart Shopping sheets used inside a shopping trip:
 *  - BatchReviewSheet: check what the continuous scanner picked up before it goes into the cart.
 *  - BillOffersSheet: discounts on the whole bill (%, ₹, coupon, member discount), each counted once.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  BigActionButton,
  Button,
  Chip,
  InfoNote,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import type { LocalCart } from '../../services/cartStore';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import type { BatchRow } from '../../utils/batchItems';
import type { BillOffer, CartTotals } from '../../utils/cartMath';
import { uuid } from '../../utils/id';
import { parseRupeesToPaise } from '../../utils/money';
import { describeOffer } from '../../utils/offerParse';
import { useMoney } from './CartWidgets';

type TFn = (k: StringKey, v?: Record<string, string | number>) => string;

export function offerText(t: TFn, o: Parameters<typeof describeOffer>[0]): string {
  const d = describeOffer(o);
  return t(d.key as StringKey, d.vars);
}

// ---------------- continuous scan: review ----------------
export function BatchReviewSheet({
  rows,
  currency,
  onClose,
  onAdd,
}: {
  rows: BatchRow[] | null;
  currency: string;
  onClose: () => void;
  onAdd: (rows: BatchRow[]) => void;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  const list = rows ?? [];
  const n = list.length;
  return (
    <Sheet
      visible={!!rows}
      onClose={onClose}
      tall
      title={t('shop.batch.reviewTitle')}
      subtitle={t('shop.batch.reviewSub')}
      footer={
        n ? (
          <BigActionButton
            glyph="🛒"
            label={n === 1 ? t('shop.batch.addAll.one') : t('shop.batch.addAll.other', { n })}
            onPress={() => onAdd(list)}
            testID="cart-batch-add"
          />
        ) : undefined
      }
    >
      {!n ? <InfoNote text={t('shop.batch.nothing')} /> : null}
      {list.map((r, i) => {
        const name = r.name ?? (r.barcode ? t('shop.batch.unknown', { code: r.barcode }) : t('cart.noStore'));
        const lines: string[] = [];
        if (r.unit === 'pc' && r.count > 1) {
          lines.push(t('shop.batch.count', { n: r.count }));
        }
        if (r.unit_price_paise !== null) {
          lines.push(
            r.price_source === 'shelf_scan'
              ? t('shop.batch.labelPrice', { amount: money(r.unit_price_paise, currency) })
              : t('cart.item.yourLast', { amount: money(r.unit_price_paise, currency) }),
          );
        }
        if (r.mrp_paise !== null) {
          lines.push(t('shop.batch.labelMrp', { amount: money(r.mrp_paise, currency) }));
        }
        if (r.offer) {
          lines.push(t('shop.batch.labelOffer', { offer: offerText(t, r.offer) }));
        }
        if (r.labelUnclear) {
          lines.push(t('shop.batch.labelNothing'));
        }
        if (r.unit_price_paise === null && r.mrp_paise === null) {
          lines.push(`⚠ ${t('cart.needsPrice')}`);
        }
        return (
          <View
            key={`${r.barcode ?? 'label'}-${i}`}
            style={[styles.row, { borderColor: colors.hairlineGold }]}
            accessible
            accessibilityLabel={`${name}. ${lines.join('. ')}`}
            testID={`cart-batch-row-${i}`}
          >
            <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={2}>
              {name}
            </Text>
            {lines.map(l => (
              <Text key={l} style={[type.small, { color: colors.textMuted }]}>
                {l}
              </Text>
            ))}
          </View>
        );
      })}
    </Sheet>
  );
}

// ---------------- discounts on the whole bill ----------------
type BillKind = BillOffer['kind'];
const BILL_KINDS: BillKind[] = ['bill_percent', 'bill_flat', 'coupon', 'membership'];

export function BillOffersSheet({
  visible,
  cart,
  totals,
  onClose,
  onChange,
}: {
  visible: boolean;
  cart: LocalCart;
  totals: CartTotals;
  onClose: () => void;
  onChange: (offers: BillOffer[]) => void;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { show } = useToast();
  const money = useMoney();
  const offers = cart.bill_offers ?? [];
  const [kind, setKind] = useState<BillKind>('bill_percent');
  const [mode, setMode] = useState<'pct' | 'amt'>('pct');
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [minBill, setMinBill] = useState('');
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setValue('');
      setCode('');
      setMinBill('');
      setOk(false);
      setErr(null);
    }
  }, [visible]);

  const pct = kind === 'bill_percent' || ((kind === 'coupon' || kind === 'membership') && mode === 'pct');

  const add = () => {
    const min = minBill.trim() ? parseRupeesToPaise(minBill) : null;
    let bps: number | undefined;
    let paise: number | undefined;
    if (value.trim()) {
      if (pct) {
        const n = Number(value.replace(',', '.'));
        if (!Number.isFinite(n) || n <= 0 || n > 100) {
          setErr(t('shop.billOffer.bad'));
          return;
        }
        bps = Math.round(n * 100);
      } else {
        const p = parseRupeesToPaise(value);
        if (p === null || p <= 0) {
          setErr(t('shop.billOffer.bad'));
          return;
        }
        paise = p;
      }
    } else if (kind === 'bill_percent' || kind === 'bill_flat') {
      setErr(t('shop.billOffer.bad'));
      return;
    }
    if (minBill.trim() && (min === null || min <= 0)) {
      setErr(t('shop.billOffer.bad'));
      return;
    }
    if (kind === 'coupon' && !code.trim()) {
      setErr(t('shop.billOffer.code'));
      return;
    }
    const common = {
      id: uuid(),
      confirmed: ok,
      ...(min ? { min_bill_paise: min } : {}),
    };
    let o: BillOffer;
    if (kind === 'bill_percent') {
      o = { kind, bps: bps!, ...common };
    } else if (kind === 'bill_flat') {
      o = { kind, paise: paise!, ...common };
    } else if (kind === 'coupon') {
      o = { kind, code: code.trim().toUpperCase(), ...(bps ? { bps } : {}), ...(paise ? { paise } : {}), ...common };
    } else {
      o = { kind, ...(bps ? { bps } : {}), ...(paise ? { paise } : {}), ...common };
    }
    onChange([...offers, o]);
    setValue('');
    setCode('');
    setMinBill('');
    setOk(false);
    setErr(null);
  };

  const remove = (i: number) => {
    const before = offers;
    onChange(offers.filter((_, k) => k !== i));
    show({
      message: t('cart.deleted', { name: offerText(t, before[i]) }),
      actionLabel: t('cart.undo'),
      onAction: () => onChange(before),
      durationMs: 6000,
    });
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      tall
      title={t('shop.billOffer.title')}
      subtitle={t('shop.billOffer.sub')}
    >
      {!offers.length ? <InfoNote text={t('shop.billOffer.none')} /> : null}
      {offers.map((o, i) => {
        const r = totals.bill_offers[i];
        const status = r
          ? t(`shop.billOffer.status.${r.status}` as StringKey, {
              amount: money(r.discount_paise, cart.currency),
            })
          : '';
        const label = offerText(t, o);
        return (
          <View key={o.id ?? i} style={[styles.offer, { borderColor: colors.hairlineGold }]}>
            <View style={styles.flex}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>{label}</Text>
              <Text
                style={[type.small, { color: r?.status === 'applied' ? colors.gold : colors.warning }]}
                testID={`bill-offer-status-${i}`}
              >
                {status}
              </Text>
            </View>
            <Button
              label={t('shop.billOffer.remove')}
              variant="ghost"
              onPress={() => remove(i)}
              testID={`bill-offer-remove-${i}`}
            />
          </View>
        );
      })}

      <View style={styles.chips}>
        {BILL_KINDS.map(k => (
          <Chip
            key={k}
            label={t(`shop.billOffer.kind.${k}` as StringKey)}
            selected={kind === k}
            onPress={() => {
              setKind(k);
              setMode(k === 'bill_flat' ? 'amt' : 'pct');
              setErr(null);
            }}
          />
        ))}
      </View>
      {kind === 'coupon' ? (
        <TextField
          label={t('shop.billOffer.code')}
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          maxLength={40}
          testID="bill-offer-code"
        />
      ) : null}
      {kind === 'coupon' || kind === 'membership' ? (
        <SegmentedControl
          options={[
            { value: 'pct', label: t('shop.offer.kind.percent') },
            { value: 'amt', label: t('shop.offer.kind.flat') },
          ]}
          value={mode}
          onChange={v => setMode(v as 'pct' | 'amt')}
        />
      ) : null}
      <TextField
        label={pct ? t('shop.billOffer.pct') : t('shop.billOffer.amount')}
        value={value}
        onChangeText={v => {
          setValue(v);
          setErr(null);
        }}
        keyboardType="decimal-pad"
        error={err}
        style={styles.mt}
        testID="bill-offer-value"
      />
      <TextField
        label={t('shop.billOffer.minBill')}
        value={minBill}
        onChangeText={setMinBill}
        keyboardType="decimal-pad"
        prefix={cart.currency === 'INR' ? '₹' : cart.currency}
        testID="bill-offer-min"
      />
      <Pressable
        style={styles.switchRow}
        onPress={() => setOk(v => !v)}
        accessibilityRole="switch"
        accessibilityState={{ checked: ok }}
        accessibilityLabel={kind === 'membership' ? t('shop.billOffer.member') : t('shop.billOffer.confirm')}
        accessibilityHint={t('shop.item.offerConfirmHint')}
        testID="bill-offer-confirm"
      >
        <View style={styles.flex}>
          <Text style={[type.body, { color: colors.text }]}>
            {kind === 'membership' ? t('shop.billOffer.member') : t('shop.billOffer.confirm')}
          </Text>
          <Text style={[type.caption, { color: colors.textMuted }]}>{t('shop.item.offerConfirmHint')}</Text>
        </View>
        <Switch
          value={ok}
          onValueChange={setOk}
          trackColor={{ false: colors.surface3, true: colors.goldMuted }}
          thumbColor={ok ? colors.gold : colors.textMuted}
        />
      </Pressable>
      <BigActionButton glyph="＋" label={t('shop.billOffer.add')} onPress={add} testID="bill-offer-add" />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: spacing.sm },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    minHeight: MIN_TOUCH,
  },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginVertical: spacing.md },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH + 12,
    marginVertical: spacing.sm,
    gap: spacing.md,
  },
});
