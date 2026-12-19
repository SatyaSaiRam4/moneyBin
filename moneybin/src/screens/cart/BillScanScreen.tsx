/**
 * Smart Shopping "Scan the full bill" (route ShopBill { cartId? }).
 *
 * Steps: 1) photo of the bill (on-device OCR) or type it → 2) check the lines (uncertain ones first,
 * tap to fix, match to the list) → save with POST /v1/carts/{id}/apply-bill → 3) find the payment
 * (the existing FinishSheet: link a captured payment or record one, with the duplicate check, so no
 * second expense is made) → done: planned vs actual, called "saved" only when the bill backs it up.
 * Without a cartId a new trip is made from the bill alone.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ApplyBillResult, Cart } from '../../api/cartTypes';
import { ApiError } from '../../api/client';
import { compareBill } from '../../utils/billMatch';
import {
  BigActionButton,
  Button,
  Card,
  InfoNote,
  PlainEmptyState,
  Screen,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { mediaCapture } from '../../native/mediaCapture';
import { receiptOcr } from '../../native/receiptOcr';
import { cartStore, cartTotals } from '../../services/cartStore';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage } from '../../state/useQuery';
import { radii, spacing, type, useTheme } from '../../theme';
import {
  billToApplyBody,
  parseShoppingBill,
  type BillLine,
  type ShoppingBill,
} from '../../utils/billParse';
import { formatQty } from '../../utils/cartMath';
import { uuid } from '../../utils/id';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';
import { CartAmount, useMoney } from './CartWidgets';
import { FinishSheet } from './FinishSheet';

/** Sample bill used by "Take a photo" in demo mode (clearly sample data). */
export const DEMO_BILL_TEXT = `RATNADEEP SUPERMARKET
Bill No: 4521  Date: 10/12/2026
Item Qty MRP Rate Amount
AMUL BUTTER 100G 1 58.00 56.00 56.00
TATA SALT 1KG 1 28.00 28.00 28.00
TOMATO LOOSE 0.750 40.00 30.00
Lays Classic 52g 2 20.00 40.00
Net Payable 154.00
You saved 4.00`;

export interface ReviewLine extends BillLine {
  /** stable phone id: used as the new item's id, so a retried save adds nothing twice */
  key: string;
  /** cart item this line is the same as (null = new item) */
  match: string | null;
}

interface ListItem {
  id: string;
  name: string;
  line_total_paise: number;
}

/** Pre-match bill lines to the list by name (same rule as the server's compare_bill). */
export function matchLines(lines: BillLine[], list: ListItem[]): ReviewLine[] {
  const out: ReviewLine[] = lines.map(l => ({ ...l, key: uuid(), match: null }));
  if (!list.length) {
    return out;
  }
  const r = compareBill(list, out.map(l => ({ name: l.name, amount_paise: l.amount_paise })));
  const used = new Set<number>();
  for (const m of r.matched) {
    const k = out.findIndex(
      (l, i) => !used.has(i) && l.name === m.bill_name && l.amount_paise === m.bill_paise,
    );
    if (k >= 0) {
      used.add(k);
      out[k].match = m.cart_item_id;
    }
  }
  return out;
}

type Step = 'photo' | 'check' | 'pay' | 'done';

export function BillScanScreen({ params }: ScreenProps<'ShopBill'>) {
  const { api } = useSession();
  const { t, prefs } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const { invalidate } = useData();
  const nav = useNav();
  const money = useMoney();
  const demo = api?.mode === 'demo';
  const givenCart = params?.cartId ?? null;

  const [step, setStep] = useState<Step>('photo');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [bill, setBill] = useState<ShoppingBill | null>(null);
  const [lines, setLines] = useState<ReviewLine[]>([]);
  const [total, setTotal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<ReviewLine | null>(null);
  const [removing, setRemoving] = useState<ReviewLine | null>(null);
  const [cartId, setCartId] = useState<string | null>(givenCart);
  const [serverCart, setServerCart] = useState<Cart | null>(null);
  const [result, setResult] = useState<ApplyBillResult | null>(null);
  const [paying, setPaying] = useState(false);
  const canPhoto = demo || mediaCapture.isSupported();

  // the list this bill completes: the phone's copy of an active trip, else the server's (completed)
  useEffect(() => {
    if (!givenCart || cartStore.get(givenCart) || !api) {
      return;
    }
    api
      .getCart(givenCart)
      .then(setServerCart)
      .catch(() => null);
  }, [api, givenCart]);
  const local = givenCart ? cartStore.get(givenCart) : undefined;
  const listItems: ListItem[] = useMemo(() => {
    if (local) {
      return local.items
        .filter(i => !i.deleted)
        .map(i => ({ id: i.id, name: i.name, line_total_paise: 0 }));
    }
    return (serverCart?.items ?? [])
      .filter(i => !i.deleted)
      .map(i => ({ id: i.id, name: i.name, line_total_paise: i.line_total_paise }));
  }, [local, serverCart]);
  const currency = local?.currency ?? serverCart?.currency ?? 'INR';

  const readBillText = (raw: string | null) => {
    const b = parseShoppingBill(raw);
    if (!b.lines.length) {
      setError(t('shop.bill.nothing'));
      return;
    }
    setError(null);
    setBill(b);
    setLines(matchLines(b.lines, listItems));
    setTotal(b.total_paise ? paiseToInput(b.total_paise) : '');
    setStep('check');
  };

  const take = async (pick: boolean) => {
    setError(null);
    try {
      if (demo) {
        readBillText(DEMO_BILL_TEXT);
        return;
      }
      const img = pick
        ? await mediaCapture.pickReceiptImage()
        : await mediaCapture.captureReceiptPhoto();
      if (!img) {
        return;
      }
      setPhoto(img.uri);
      if (!receiptOcr.isSupported()) {
        setError(t('shop.bill.noOcr'));
        return;
      }
      setReading(true);
      const raw = await receiptOcr.readText(img.uri, prefs.language === 'hi');
      setReading(false);
      if (raw) {
        setText(raw);
      }
      readBillText(raw);
    } catch (e) {
      setReading(false);
      setError(errorMessage(e));
    }
  };

  const linesSum = lines.reduce((s, l) => s + l.amount_paise, 0);
  const totalPaise = parseRupeesToPaise(total);
  const discount = bill?.discount_paise ?? 0;
  const mismatch =
    totalPaise && lines.length ? totalPaise - (linesSum - discount) : 0;
  const addsUp =
    mismatch === 0 || (!!bill && bill.tax_paise > 0 && mismatch === bill.tax_paise);
  const toCheck = lines.filter(l => l.uncertain).length + (addsUp ? 0 : 1);

  const save = async () => {
    if (!api || !bill) {
      return;
    }
    if (!totalPaise || totalPaise <= 0) {
      setError(t('shop.bill.badTotal'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let id = cartId;
      if (!id) {
        id = cartStore.createCart({ store_name: bill.store, entry_mode: 'bill' }).id;
        setCartId(id);
      }
      if (cartStore.get(id)) {
        const r = await cartStore.flush(api);
        const c = cartStore.get(id);
        if (c && (c.dirty || c.dirtyItems.length)) {
          throw new ApiError('network', t('shop.bill.offline'), 0);
        }
        if (r.failed.length) {
          throw new Error(r.failed[0].message);
        }
      }
      let attachmentId: string | null = null;
      if (photo && !demo) {
        const att = await api.uploadAttachment({
          kind: 'receipt',
          uri: photo,
          mime_type: 'image/jpeg',
          transaction_id: serverCart?.transaction_id ?? null,
          ocr_json: null,
        });
        attachmentId = att.id;
        mediaCapture.deleteTemp(photo);
        setPhoto(null);
      }
      const body = billToApplyBody(
        bill,
        lines.map(l => (l.match ? { ...l, cart_item_id: l.match } : { ...l, id: l.key })),
        totalPaise,
        new Date().toISOString(),
        attachmentId,
      );
      const res = await api.applyBill(id, body);
      if (res.cart.status === 'active') {
        cartStore.adopt(res.cart);
      }
      invalidate();
      setResult(res);
      setStep(res.cart.status === 'active' ? 'pay' : 'done');
    } catch (e) {
      setError(e instanceof ApiError && e.isOffline ? t('shop.bill.offline') : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const removeLine = (l: ReviewLine) => {
    const at = lines.findIndex(x => x.key === l.key);
    setLines(ls => ls.filter(x => x.key !== l.key));
    setRemoving(null);
    setEditing(null);
    show({
      message: t('shop.bill.removed'),
      actionLabel: t('shop.bill.undo'),
      onAction: () =>
        setLines(ls => (ls.some(x => x.key === l.key) ? ls : [...ls.slice(0, at), l, ...ls.slice(at)])),
      durationMs: 6000,
    });
  };

  const check = result?.bill_check ?? null;
  const diffSentence = check
    ? t(`shop.bill.diff.${check.kind}` as StringKey, {
        amount: money(Math.abs(check.difference_paise), currency),
      })
    : '';
  const doneSentence = [
    givenCart ? diffSentence : t('shop.bill.fromBillOnly'),
    givenCart && check?.planned_is_estimate ? t('shop.bill.estimateNote') : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Screen
      back
      title={t('shop.bill.title')}
      subtitle={t('shop.bill.sub')}
      guide={{
        key: 'shop-bill',
        autoOpen: true,
        steps: [
          { glyph: '📷', text: t('shop.bill.guide.1') },
          { glyph: '🔍', text: t('shop.bill.guide.2') },
          { glyph: '💳', text: t('shop.bill.guide.3') },
        ],
      }}
    >
      {step === 'photo' ? (
        <>
          <StepHeader step={1} total={3} title={t('shop.bill.step1')} subtitle={t('shop.bill.step1Hint')} />
          {canPhoto ? (
            <>
              <BigActionButton
                glyph="📷"
                label={t('shop.bill.photo')}
                onPress={() => take(false)}
                loading={reading}
                testID="bill-photo"
              />
              <BigActionButton
                glyph="🖼️"
                label={t('shop.bill.pick')}
                variant="secondary"
                onPress={() => take(true)}
                style={styles.mtSm}
                testID="bill-pick"
              />
            </>
          ) : null}
          {reading ? <InfoNote text={t('shop.bill.reading')} /> : null}
          <Text style={[type.label, styles.mtLg, { color: colors.textMuted }]}>{t('shop.bill.orType')}</Text>
          <TextField
            label={t('shop.bill.typeLabel')}
            value={text}
            onChangeText={setText}
            multiline
            hint={t('shop.bill.typeHint')}
            testID="bill-text"
          />
          <BigActionButton
            glyph="🔍"
            label={t('shop.bill.read')}
            variant="secondary"
            onPress={() => readBillText(text)}
            disabled={!text.trim()}
            style={styles.mtSm}
            testID="bill-read"
          />
          {error ? <InfoNote tone="warning" text={error} /> : null}
        </>
      ) : null}

      {step === 'check' && bill ? (
        <>
          <StepHeader step={2} total={3} title={t('shop.bill.step2')} subtitle={t('shop.bill.step2Hint')} />
          {toCheck ? (
            <View
              style={[styles.warn, { borderColor: colors.warning }]}
              accessibilityRole="alert"
              testID="bill-check-warning"
            >
              <Text style={[type.bodyStrong, { color: colors.warning }]}>
                {toCheck === 1
                  ? t('shop.bill.checkLines.one')
                  : t('shop.bill.checkLines.other', { n: toCheck })}
              </Text>
              {!addsUp && totalPaise ? (
                <Text style={[type.body, { color: colors.text }]}>
                  {t('shop.bill.mismatch', {
                    lines: money(linesSum - discount, currency),
                    total: money(totalPaise, currency),
                  })}
                </Text>
              ) : null}
            </View>
          ) : (
            <InfoNote text={t('shop.bill.allGood')} />
          )}
          <Card variant="gold">
            {bill.store ? (
              <Text style={[type.bodyStrong, { color: colors.text }]}>
                {t('shop.bill.store')}: {bill.store}
              </Text>
            ) : null}
            {bill.date ? (
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t('shop.bill.date', { date: bill.date })}
              </Text>
            ) : null}
            <TextField
              label={t('shop.bill.total')}
              value={total}
              onChangeText={setTotal}
              keyboardType="decimal-pad"
              prefix={currency === 'INR' ? '₹' : currency}
              testID="bill-total"
            />
            {bill.tax_paise ? (
              <Text style={[type.small, { color: colors.textMuted }]}>
                {t('shop.bill.tax', { amount: money(bill.tax_paise, currency) })}
              </Text>
            ) : null}
            {bill.discount_paise ? (
              <Text style={[type.small, { color: colors.textMuted }]}>
                {t('shop.bill.discount', { amount: money(bill.discount_paise, currency) })}
              </Text>
            ) : null}
            {bill.printed_savings_paise ? (
              <Text style={[type.small, { color: colors.textMuted }]}>
                {t('shop.bill.shopSaved', { amount: money(bill.printed_savings_paise, currency) })}
              </Text>
            ) : null}
          </Card>
          {lines.length ? (
            [...lines]
              .sort((a, b) => Number(b.uncertain) - Number(a.uncertain))
              .map(l => (
                <LineRow
                  key={l.key}
                  line={l}
                  currency={currency}
                  matchName={listItems.find(i => i.id === l.match)?.name ?? null}
                  showMatch={listItems.length > 0}
                  onPress={() => setEditing(l)}
                />
              ))
          ) : (
            <PlainEmptyState glyph="🧾" title={t('shop.bill.noLines')} />
          )}
          {error ? <InfoNote tone="warning" text={error} /> : null}
          <StepButtons
            onBack={() => setStep('photo')}
            onNext={save}
            nextLabel={t('shop.bill.save')}
            nextGlyph="💾"
            nextDisabled={!lines.length}
            nextLoading={saving}
            nextTestID="bill-save"
          />
        </>
      ) : null}

      {step === 'pay' && result ? (
        <>
          <StepHeader step={3} total={3} title={t('shop.bill.step3')} subtitle={t('shop.bill.step3Hint')} />
          <InfoNote text={t('shop.bill.savedLines', { matched: result.matched, added: result.added })} />
          <Card variant="gold">
            <Text style={[type.label, { color: colors.textMuted }]}>{t('shop.bill.total')}</Text>
            <CartAmount
              paise={result.cart.bill_total_paise ?? result.cart.estimated_total_paise}
              currency={currency}
              style={type.amountLarge}
            />
          </Card>
          <BigActionButton
            glyph="💳"
            label={t('shop.bill.findPayment')}
            onPress={() => setPaying(true)}
            style={styles.mtLg}
            testID="bill-find-payment"
          />
          <Button
            label={t('shop.bill.later')}
            variant="ghost"
            onPress={() => setStep('done')}
            style={styles.mtSm}
            testID="bill-pay-later"
          />
          {cartId ? (
            <FinishSheet
              visible={paying}
              cartId={cartId}
              onClose={() => setPaying(false)}
              onDone={() => {
                setPaying(false);
                setStep('done');
              }}
            />
          ) : null}
        </>
      ) : null}

      {step === 'done' && result ? (
        <SuccessPanel title={t('shop.bill.doneTitle')} sentence={doneSentence}>
          <Text testID="bill-done-sentence" style={styles.hidden}>
            {doneSentence}
          </Text>
          <BigActionButton
            glyph="🛒"
            label={t('shop.bill.openTrip')}
            onPress={() => {
              nav.pop();
              if (cartId) {
                nav.push('CartSession', { id: cartId });
              }
            }}
            testID="bill-open-trip"
          />
        </SuccessPanel>
      ) : null}

      <LineSheet
        line={editing}
        currency={currency}
        list={listItems}
        onClose={() => setEditing(null)}
        onSave={l => {
          setLines(ls => ls.map(x => (x.key === l.key ? l : x)));
          setEditing(null);
        }}
        onRemove={l => setRemoving(l)}
      />
      <ConfirmSheet
        visible={!!removing}
        onClose={() => setRemoving(null)}
        title={t('shop.bill.removeTitle')}
        body={t('shop.bill.removeBody', { name: removing?.name ?? '' })}
        confirmLabel={t('shop.bill.removeYes')}
        danger
        onConfirm={() => removing && removeLine(removing)}
      />
    </Screen>
  );
}

function LineRow({
  line,
  currency,
  matchName,
  showMatch,
  onPress,
}: {
  line: ReviewLine;
  currency: string;
  matchName: string | null;
  showMatch: boolean;
  onPress: () => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const money = useMoney();
  const amount = money(line.amount_paise, currency);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('shop.bill.lineA11y', { name: line.name, amount })}
      style={({ pressed }) => [
        styles.line,
        {
          borderColor: line.uncertain ? colors.warning : colors.border,
          backgroundColor: pressed ? colors.surface2 : colors.surface,
        },
      ]}
      testID={`bill-line-${line.key}`}
    >
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={3}>
          {line.name}
        </Text>
        {line.unit_price_paise !== null ? (
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('shop.bill.lineSub', {
              qty: formatQty(line.qty_milli, line.unit),
              price: money(line.unit_price_paise, currency),
            })}
          </Text>
        ) : null}
        {line.uncertain ? (
          <Text style={[type.small, { color: colors.warning }]}>
            {t('shop.bill.lineCheck')}
            {line.reason ? ` – ${t(`shop.bill.reason.${line.reason}` as StringKey)}` : ''}
          </Text>
        ) : null}
        {showMatch ? (
          <Text style={[type.small, { color: colors.textMuted }]}>
            {matchName ? t('shop.bill.matches', { name: matchName }) : `＋ ${t('shop.bill.newItem')}`}
          </Text>
        ) : null}
      </View>
      <CartAmount paise={line.amount_paise} currency={currency} />
    </Pressable>
  );
}

function qtyInput(qtyMilli: number): string {
  return qtyMilli % 1000 === 0 ? String(qtyMilli / 1000) : (qtyMilli / 1000).toFixed(3);
}

/** "2" → 2 pieces; "0.750" → 750 g (kg). Null when it isn't a sensible quantity. */
export function parseBillQty(s: string): { unit: 'pc' | 'kg'; qty_milli: number } | null {
  const v = s.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(v)) {
    return null;
  }
  const [i, f = ''] = v.split('.');
  const milli = Number(i) * 1000 + Number((f + '000').slice(0, 3));
  if (!(milli > 0) || milli > 1_000_000) {
    return null;
  }
  return milli % 1000 === 0 ? { unit: 'pc', qty_milli: milli } : { unit: 'kg', qty_milli: milli };
}

function LineSheet({
  line,
  currency,
  list,
  onClose,
  onSave,
  onRemove,
}: {
  line: ReviewLine | null;
  currency: string;
  list: ListItem[];
  onClose: () => void;
  onSave: (l: ReviewLine) => void;
  onRemove: (l: ReviewLine) => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [amount, setAmount] = useState('');
  const [mrp, setMrp] = useState('');
  const [match, setMatch] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const prefix = currency === 'INR' ? '₹' : currency;

  useEffect(() => {
    if (line) {
      setName(line.name);
      setQty(qtyInput(line.qty_milli));
      setPrice(line.unit_price_paise !== null ? paiseToInput(line.unit_price_paise) : '');
      setAmount(paiseToInput(line.amount_paise));
      setMrp(line.mrp_paise !== null ? paiseToInput(line.mrp_paise) : '');
      setMatch(line.match);
      setErr(null);
    }
  }, [line]);

  const save = () => {
    if (!line) {
      return;
    }
    const a = parseRupeesToPaise(amount);
    if (a === null || a < 0) {
      setErr(t('shop.bill.edit.badAmount'));
      return;
    }
    const q = parseBillQty(qty);
    if (!q) {
      setErr(t('shop.bill.edit.badQty'));
      return;
    }
    onSave({
      ...line,
      name: name.trim() || line.name,
      ...q,
      unit_price_paise: price.trim() ? parseRupeesToPaise(price) : null,
      mrp_paise: mrp.trim() ? parseRupeesToPaise(mrp) : null,
      amount_paise: a,
      match,
      uncertain: false, // the user checked it
      reason: null,
      confidence: 1,
    });
  };

  return (
    <Sheet
      visible={!!line}
      onClose={onClose}
      title={t('shop.bill.edit.title')}
      tall
      footer={
        <View>
          <BigActionButton
            glyph="✓"
            label={t('shop.bill.edit.save')}
            onPress={save}
            testID="bill-line-save"
          />
          <BigActionButton
            label={t('shop.bill.remove')}
            variant="danger"
            onPress={() => line && onRemove(line)}
            style={styles.mtSm}
            testID="bill-line-remove"
          />
        </View>
      }
    >
      <TextField label={t('shop.bill.edit.name')} value={name} onChangeText={setName} testID="bill-line-name" />
      <TextField
        label={t('shop.bill.edit.qty')}
        value={qty}
        onChangeText={setQty}
        keyboardType="decimal-pad"
        testID="bill-line-qty"
      />
      <TextField
        label={t('shop.bill.edit.price')}
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        prefix={prefix}
        testID="bill-line-price"
      />
      <TextField
        label={t('shop.bill.edit.amount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix={prefix}
        error={err}
        testID="bill-line-amount"
      />
      <TextField
        label={t('shop.bill.edit.mrp')}
        value={mrp}
        onChangeText={setMrp}
        keyboardType="decimal-pad"
        prefix={prefix}
        testID="bill-line-mrp"
      />
      {list.length ? (
        <>
          <Text style={[type.label, styles.mtLg, { color: colors.textMuted }]}>
            {t('shop.bill.edit.match')}
          </Text>
          {[{ id: null as string | null, name: t('shop.bill.newItem') }, ...list].map(o => {
            const selected = match === o.id;
            return (
              <Pressable
                key={o.id ?? 'new'}
                onPress={() => setMatch(o.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={o.name}
                style={[
                  styles.choice,
                  {
                    borderColor: selected ? colors.gold : colors.border,
                    backgroundColor: selected ? colors.goldMuted : colors.surface2,
                  },
                ]}
                testID={`bill-match-${o.id ?? 'new'}`}
              >
                <Text style={[type.body, { color: colors.text }]}>
                  {selected ? '✓ ' : ''}
                  {o.id ? o.name : `＋ ${o.name}`}
                </Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </Sheet>
  );
}

/** Totals of a trip still on the phone (re-exported for tests). */
export const localTotal = (id: string) => {
  const c = cartStore.get(id);
  return c ? cartTotals(c).total_paise : null;
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mtSm: { marginTop: spacing.sm },
  mtLg: { marginTop: spacing.lg },
  hidden: { height: 0, width: 0, opacity: 0 },
  warn: {
    borderWidth: 2,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.sm,
    minHeight: 56,
    gap: spacing.md,
  },
  choice: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginTop: spacing.sm,
    minHeight: 56,
    justifyContent: 'center',
  },
});
