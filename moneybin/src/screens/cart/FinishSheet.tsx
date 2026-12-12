import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Cart, PaymentCandidate, Reconciliation } from '../../api/cartTypes';
import { ApiError } from '../../api/client';
import {
  Button,
  Card,
  InfoNote,
  SegmentedControl,
  Sheet,
  TextField,
} from '../../components';
import { mediaCapture } from '../../native/mediaCapture';
import { cartStore, cartTotals, newClientId } from '../../services/cartStore';
import { readReceipt } from '../../services/receiptMedia';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useToast } from '../../state/ToastContext';
import { errorMessage } from '../../state/useQuery';
import { radii, spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { CartAmount, useMoney } from './CartWidgets';

type Mode = 'link' | 'record' | 'none';

/** 409 from complete(record) when the payment looks already recorded. */
export function duplicateCandidates(e: unknown): PaymentCandidate[] | null {
  if (e instanceof ApiError && e.status === 409) {
    const c = (e.details as { candidates?: PaymentCandidate[] } | null)?.candidates;
    return Array.isArray(c) ? c : null;
  }
  return null;
}

function CandidateRow({
  c,
  selected,
  onPress,
  currency,
}: {
  c: PaymentCandidate;
  selected: boolean;
  onPress: () => void;
  currency: string;
}) {
  const { colors } = useTheme();
  const { t } = usePrefs();
  const money = useMoney();
  const diff =
    c.amount_diff_paise === 0
      ? t('cart.finish.same')
      : c.amount_diff_paise > 0
      ? t('cart.finish.diffMore', { amount: money(c.amount_diff_paise, currency) })
      : t('cart.finish.diffLess', { amount: money(-c.amount_diff_paise, currency) });
  const sub = [
    formatDateTime(c.occurred_at),
    c.app_source ? t('cart.finish.via', { app: c.app_source }) : null,
    c.has_receipt ? t('cart.finish.hasReceipt') : null,
    c.linked_cart_id ? t('cart.finish.dupLinked') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={t('cart.finish.selectA11y', {
        amount: money(c.amount_paise, currency),
        date: formatDateTime(c.occurred_at),
      })}
      style={[
        styles.cand,
        {
          borderColor: selected ? colors.gold : colors.border,
          backgroundColor: selected ? colors.goldMuted : colors.surface2,
        },
      ]}
    >
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={1}>
          {c.label ?? '—'}
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]} numberOfLines={2}>
          {sub}
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>{diff}</Text>
      </View>
      <CartAmount paise={c.amount_paise} currency={currency} />
    </Pressable>
  );
}

/** Finish shopping: link a captured payment, record a new one (after a duplicate check), or neither. */
export function FinishSheet({
  visible,
  cartId,
  onClose,
  onDone,
}: {
  visible: boolean;
  cartId: string;
  onClose: () => void;
  onDone: (cart: Cart) => void;
}) {
  const { api } = useSession();
  const { colors } = useTheme();
  const { t } = usePrefs();
  const { invalidate } = useData();
  const { show } = useToast();
  const money = useMoney();
  const local = cartStore.get(cartId);
  const currency = local?.currency ?? 'INR';
  const estimate = local ? cartTotals(local).total_paise : 0;
  const unpriced = local ? cartTotals(local).unpriced_count : 0;
  const [mode, setMode] = useState<Mode>('link');
  const [cands, setCands] = useState<PaymentCandidate[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dups, setDups] = useState<PaymentCandidate[] | null>(null);
  const [clientId] = useState(newClientId);

  const load = useCallback(async () => {
    if (!api) {
      return;
    }
    setError(null);
    setCands(null);
    try {
      const r = await cartStore.flush(api);
      if (cartStore.get(cartId)?.dirty || cartStore.get(cartId)?.dirtyItems.length) {
        throw new ApiError('network', t('cart.finish.offline'), 0);
      }
      if (r.failed.length) {
        throw new Error(r.failed[0].message);
      }
      const res = await api.getPaymentCandidates(cartId);
      setCands(res.items);
      setSelected(res.items[0]?.transaction_id ?? null);
      setMode(res.items.length ? 'link' : 'record');
    } catch (e) {
      setError(e instanceof ApiError && e.isOffline ? t('cart.finish.offline') : errorMessage(e));
    }
  }, [api, cartId, t]);

  useEffect(() => {
    if (visible) {
      setDups(null);
      setAmount(estimate > 0 ? paiseToInput(estimate) : '');
      load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const finish = async (body: Parameters<NonNullable<typeof api>['completeCart']>[1]) => {
    if (!api) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cart = await api.completeCart(cartId, body);
      cartStore.forget(cartId);
      invalidate();
      show({
        message: cart.payment
          ? t('cart.finish.done', { amount: money(cart.payment.amount_paise, currency) })
          : t('cart.finish.doneNone'),
      });
      onDone(cart);
    } catch (e) {
      const d = duplicateCandidates(e);
      if (d) {
        setDups(d);
      } else {
        setError(e instanceof ApiError && e.isOffline ? t('cart.finish.offline') : errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const recordPaise = parseRupeesToPaise(amount);
  const submit = () => {
    if (mode === 'link' && selected) {
      finish({ mode: 'link', transaction_id: selected });
    } else if (mode === 'record' && recordPaise && recordPaise > 0) {
      finish({ mode: 'record', amount_paise: recordPaise, client_id: clientId });
    } else if (mode === 'none') {
      finish({ mode: 'none' });
    }
  };

  const confirmLabel =
    mode === 'link'
      ? t('cart.finish.confirmLink')
      : mode === 'record'
      ? t('cart.finish.confirmRecord', { amount: money(recordPaise ?? 0, currency) })
      : t('cart.finish.confirmNone');
  const disabled =
    busy ||
    !!error ||
    cands === null ||
    (mode === 'link' && !selected) ||
    (mode === 'record' && !(recordPaise && recordPaise > 0));

  if (dups) {
    const linkable = dups.filter(d => !d.linked_cart_id);
    return (
      <Sheet visible={visible} onClose={onClose} title={t('cart.finish.dupTitle')} tall>
        <InfoNote tone="warning" text={t('cart.finish.dupBody')} />
        {dups.map(d => (
          <View key={d.transaction_id} style={styles.mb}>
            <CandidateRow
              c={d}
              currency={currency}
              selected={false}
              onPress={() => undefined}
            />
            {!d.linked_cart_id ? (
              <Button
                label={t('cart.finish.linkInstead')}
                size="sm"
                onPress={() => finish({ mode: 'link', transaction_id: d.transaction_id })}
                loading={busy}
                style={styles.mtSm}
              />
            ) : null}
          </View>
        ))}
        <Button
          label={t('cart.finish.recordAnyway')}
          variant={linkable.length ? 'ghost' : 'primary'}
          onPress={() =>
            recordPaise &&
            finish({ mode: 'record', amount_paise: recordPaise, client_id: clientId, force: true })
          }
          loading={busy}
          testID="cart-record-anyway"
        />
        {error ? <InfoNote tone="warning" text={error} /> : null}
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('cart.finish.title')}
      tall
      footer={
        <Button
          label={confirmLabel}
          onPress={submit}
          disabled={disabled}
          loading={busy}
          testID="cart-finish-confirm"
        />
      }
    >
      <Card variant="gold">
        <Text style={[type.label, { color: colors.textMuted }]}>{t('cart.finish.estimate')}</Text>
        <CartAmount paise={estimate} currency={currency} style={type.amountLarge} />
        {unpriced ? (
          <Text style={[type.caption, { color: colors.warning }]}>
            {unpriced === 1
              ? t('cart.unpriced.one')
              : t('cart.unpriced.other', { n: unpriced })}
          </Text>
        ) : null}
      </Card>
      {error ? (
        <View>
          <InfoNote tone="warning" text={error} />
          <Button label={t('common.retry')} variant="outline" size="sm" onPress={load} />
        </View>
      ) : null}
      <Text style={[type.label, styles.mtLg, { color: colors.textMuted }]}>
        {t('cart.finish.how')}
      </Text>
      <SegmentedControl
        options={[
          { value: 'link', label: t('cart.finish.link') },
          { value: 'record', label: t('cart.finish.record') },
          { value: 'none', label: t('cart.finish.none') },
        ]}
        value={mode}
        onChange={v => setMode(v as Mode)}
      />
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        {mode === 'link'
          ? t('cart.finish.linkSub')
          : mode === 'record'
          ? t('cart.finish.recordSub')
          : t('cart.finish.noneSub')}
      </Text>
      {mode === 'link' ? (
        cands === null && !error ? (
          <ActivityIndicator color={colors.gold} style={styles.mtLg} />
        ) : cands && cands.length ? (
          <View style={styles.mtLg}>
            <Text style={[type.label, styles.mb, { color: colors.textMuted }]}>
              {t('cart.finish.candidates')}
            </Text>
            {cands.map(c => (
              <CandidateRow
                key={c.transaction_id}
                c={c}
                currency={currency}
                selected={selected === c.transaction_id}
                onPress={() => setSelected(c.transaction_id)}
              />
            ))}
          </View>
        ) : cands ? (
          <InfoNote text={t('cart.finish.noCandidates')} />
        ) : null
      ) : null}
      {mode === 'record' ? (
        <TextField
          label={t('cart.finish.amount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          prefix={currency === 'INR' ? '₹' : currency}
          hint={t('cart.finish.amountHint')}
          style={styles.mtLg}
          testID="cart-finish-amount"
        />
      ) : null}
    </Sheet>
  );
}

/** Compare the actual bill (photo → on-device receipt OCR) with the estimate; the photo goes to the vault. */
export function BillSheet({
  visible,
  cart,
  onClose,
}: {
  visible: boolean;
  cart: Cart | null;
  onClose: () => void;
}) {
  const { api } = useSession();
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const { show } = useToast();
  const money = useMoney();
  const [total, setTotal] = useState('');
  const [items, setItems] = useState<{ name: string; amount_paise: number }[]>([]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Reconciliation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currency = cart?.currency ?? 'INR';
  const demo = api?.mode === 'demo';

  useEffect(() => {
    if (visible) {
      setTotal(cart?.bill_total_paise ? paiseToInput(cart.bill_total_paise) : '');
      setItems([]);
      setPhoto(null);
      setResult(null);
      setError(null);
    }
  }, [visible, cart]);

  const take = async (pick: boolean) => {
    setError(null);
    try {
      const img = demo
        ? { uri: 'demo://bill.jpg' }
        : pick
        ? await mediaCapture.pickReceiptImage()
        : await mediaCapture.captureReceiptPhoto();
      if (!img) {
        return;
      }
      setPhoto(img.uri);
      setReading(true);
      const parsed = await readReceipt(img.uri, { demo, lang: prefs.language });
      setReading(false);
      if (parsed?.total_paise) {
        setTotal(paiseToInput(parsed.total_paise));
        setItems(parsed.items);
      } else {
        setError(t('cart.bill.noTotal'));
      }
    } catch (e) {
      setReading(false);
      setError(errorMessage(e));
    }
  };

  const compare = async () => {
    const paise = parseRupeesToPaise(total);
    if (!api || !cart || !paise || paise <= 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let attachmentId: string | null = null;
      if (photo && !demo) {
        const att = await api.uploadAttachment({
          kind: 'receipt',
          uri: photo,
          mime_type: 'image/jpeg',
          transaction_id: cart.transaction_id,
          ocr_json: null,
        });
        attachmentId = att.id;
        mediaCapture.deleteTemp(photo);
      }
      const r = await api.reconcileCart(cart.id, {
        bill_total_paise: paise,
        attachment_id: attachmentId,
        items,
      });
      setResult(r);
      show({ message: t('cart.bill.saved') });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const diff = result?.difference_paise ?? 0;
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('cart.bill.title')}
      tall
      footer={
        result ? (
          <Button label={t('common.done')} onPress={onClose} />
        ) : (
          <Button
            label={t('cart.bill.compare')}
            onPress={compare}
            loading={busy}
            disabled={!parseRupeesToPaise(total)}
            testID="cart-bill-compare"
          />
        )
      }
    >
      {!result ? (
        <>
          <Text style={[type.small, { color: colors.textMuted }]}>{t('cart.bill.body')}</Text>
          {mediaCapture.isSupported() || demo ? (
            <View style={[styles.rowGap, styles.mtLg]}>
              <Button
                label={t('cart.bill.photo')}
                variant="outline"
                size="sm"
                onPress={() => take(false)}
                style={styles.flex}
              />
              <Button
                label={t('cart.bill.pick')}
                variant="ghost"
                size="sm"
                onPress={() => take(true)}
                style={styles.flex}
              />
            </View>
          ) : null}
          {reading ? <InfoNote text={t('cart.bill.reading')} /> : null}
          <TextField
            label={t('cart.bill.total')}
            value={total}
            onChangeText={setTotal}
            keyboardType="decimal-pad"
            prefix={currency === 'INR' ? '₹' : currency}
            style={styles.mtLg}
            testID="cart-bill-total"
          />
        </>
      ) : (
        <>
          <Card variant="gold">
            <View style={styles.between}>
              <Text style={[type.label, { color: colors.textMuted }]}>{t('cart.bill.estimate')}</Text>
              <CartAmount paise={result.estimate_paise} currency={currency} />
            </View>
            <View style={[styles.between, styles.mtSm]}>
              <Text style={[type.label, { color: colors.textMuted }]}>{t('cart.bill.actual')}</Text>
              <CartAmount paise={result.bill_total_paise} currency={currency} />
            </View>
            <Text
              style={[
                type.bodyStrong,
                styles.mtSm,
                { color: diff > 0 ? colors.moneyOut : diff < 0 ? colors.moneyIn : colors.text },
              ]}
              testID="cart-bill-diff"
            >
              {diff === 0
                ? t('cart.bill.diffSame')
                : diff > 0
                ? t('cart.bill.diffMore', { amount: money(diff, currency) })
                : t('cart.bill.diffLess', { amount: money(-diff, currency) })}
            </Text>
          </Card>
          {result.matched.length ? (
            <BillList
              title={t('cart.bill.matched')}
              rows={result.matched.map(m => ({
                name: m.name,
                amount: m.bill_paise,
                note:
                  m.difference_paise === 0
                    ? null
                    : `${m.difference_paise > 0 ? '+' : '−'}${money(Math.abs(m.difference_paise), currency)}`,
              }))}
              currency={currency}
            />
          ) : null}
          {result.only_on_bill.length ? (
            <BillList
              title={t('cart.bill.onlyBill')}
              rows={result.only_on_bill.map(m => ({ name: m.name, amount: m.bill_paise, note: null }))}
              currency={currency}
            />
          ) : null}
          {result.only_in_cart.length ? (
            <BillList
              title={t('cart.bill.onlyCart')}
              rows={result.only_in_cart.map(m => ({ name: m.name, amount: m.estimate_paise, note: null }))}
              currency={currency}
            />
          ) : null}
        </>
      )}
      {error ? <InfoNote tone="warning" text={error} /> : null}
    </Sheet>
  );
}

function BillList({
  title,
  rows,
  currency,
}: {
  title: string;
  rows: { name: string; amount: number; note: string | null }[];
  currency: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.mtLg}>
      <Text style={[type.label, styles.mb, { color: colors.textMuted }]}>{title}</Text>
      {rows.map((r, i) => (
        <View key={`${r.name}-${i}`} style={[styles.between, styles.billRow]}>
          <Text style={[type.small, styles.flex, { color: colors.text }]} numberOfLines={1}>
            {r.name}
            {r.note ? <Text style={{ color: colors.warning }}>{`  ${r.note}`}</Text> : null}
          </Text>
          <CartAmount paise={r.amount} currency={currency} style={type.small} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mb: { marginBottom: spacing.sm },
  mtSm: { marginTop: spacing.sm },
  mtLg: { marginTop: spacing.lg },
  rowGap: { flexDirection: 'row', gap: spacing.sm },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  billRow: { paddingVertical: 6 },
  cand: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
});
