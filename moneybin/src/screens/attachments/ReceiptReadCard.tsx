import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Attachment, ParsedReceipt } from '../../api/attachmentTypes';
import type { Category, Transaction } from '../../api/types';
import {
  AmountText,
  Badge,
  BigActionButton,
  Button,
  Card,
  Icon,
  InfoNote,
  Sheet,
  TextField,
} from '../../components';
import { usePrefs } from '../../state/PrefsContext';
import { useMutate } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { formatDayKey } from '../../utils/date';
import {
  formatPaise,
  MASK,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { confidenceLevel } from '../../utils/receiptParse';
import { useCategories } from '../shared/hooks';
import { CategoryPickerSheet, ConfirmSheet } from '../shared/Pickers';

function ConfidenceBadge({ c }: { c: number }) {
  const { t } = usePrefs();
  const level = confidenceLevel(c);
  return (
    <Badge
      tone={level === 'high' ? 'in' : level === 'medium' ? 'gold' : 'warning'}
      label={t(`media.ocr.conf.${level}`)}
      accessibilityLabel={t('media.ocr.confA11y', {
        level: t(`media.ocr.conf.${level}`),
      })}
    />
  );
}

function Field({
  label,
  children,
  confidence,
}: {
  label: string;
  children: React.ReactNode;
  confidence: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[type.caption, styles.fieldLabel, { color: colors.textMuted }]}>
        {label}
      </Text>
      <View style={styles.fieldValue}>{children}</View>
      <ConfidenceBadge c={confidence} />
    </View>
  );
}

/**
 * "We read this receipt" — fields found on the phone, each with its confidence. Nothing is applied
 * to the payment until the user confirms an action.
 */
export function ReceiptReadCard({
  t: tx,
  attachment,
  onDismiss,
}: {
  t: Transaction;
  attachment: Attachment & { ocr_json: ParsedReceipt };
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const mutate = useMutate();
  const r = attachment.ocr_json;
  const [confirm, setConfirm] = useState(false);
  const [split, setSplit] = useState(false);
  const [busy, setBusy] = useState(false);
  const money = (p: number) => (prefs.privacyMode ? MASK : formatPaise(p));
  const differs = r.total_paise !== null && r.total_paise !== tx.amount_paise;
  const canUse = !!(r.merchant || r.date);

  const applyMeta = async () => {
    setBusy(true);
    const ok = await mutate(
      a =>
        a.applyReceipt(tx.id, {
          attachment_id: attachment.id,
          use_merchant: !!r.merchant,
          use_date: !!r.date,
        }),
      { success: t('media.ocr.applied') },
    );
    setBusy(false);
    setConfirm(false);
    if (ok) {
      onDismiss();
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Icon name="check" size={16} color={colors.gold} />
        <Text style={[type.bodyStrong, styles.headText, { color: colors.goldLight }]}>
          {t('media.ocr.title')}
        </Text>
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('media.ocr.ignore')}
          style={styles.close}
        >
          <Icon name="close" size={16} color={colors.textMuted} />
          <Text style={[type.caption, styles.closeText, { color: colors.textMuted }]}>
            {t('media.ocr.ignore')}
          </Text>
        </Pressable>
      </View>
      <Text style={[type.caption, { color: colors.textMuted }]}>
        {t('media.ocr.onPhone')}
      </Text>

      <Field label={t('media.ocr.amount')} confidence={r.confidence.total}>
        {r.total_paise !== null ? (
          <AmountText paise={r.total_paise} size="sm" />
        ) : (
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t('media.ocr.notFound')}
          </Text>
        )}
      </Field>
      <Field label={t('media.ocr.date')} confidence={r.confidence.date}>
        <Text style={[type.body, { color: colors.text }]}>
          {r.date ? formatDayKey(r.date, true) : t('media.ocr.notFound')}
        </Text>
      </Field>
      <Field label={t('media.ocr.merchant')} confidence={r.confidence.merchant}>
        <Text style={[type.body, { color: colors.text }]} numberOfLines={2}>
          {r.merchant ?? t('media.ocr.notFound')}
        </Text>
      </Field>
      {r.items.length ? (
        <Field
          label={t('media.ocr.items', { n: r.items.length })}
          confidence={r.confidence.items}
        >
          <Text style={[type.body, { color: colors.text }]} numberOfLines={3}>
            {r.items
              .slice(0, 4)
              .map(i => i.name)
              .join(', ')}
            {r.items.length > 4 ? '…' : ''}
          </Text>
        </Field>
      ) : null}
      {r.gstin ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          GSTIN {r.gstin}
        </Text>
      ) : null}

      {differs ? (
        <InfoNote
          tone="warning"
          text={t('media.ocr.amountDiffers', {
            receipt: money(r.total_paise ?? 0),
            payment: money(tx.amount_paise),
          })}
        />
      ) : null}

      <View style={styles.actions}>
        {canUse ? (
          <BigActionButton
            glyph="check"
            label={t('media.ocr.useMerchantDate')}
            onPress={() => setConfirm(true)}
            testID="receipt-use"
          />
        ) : null}
        {r.items.length ? (
          <BigActionButton
            glyph="scissors"
            variant="secondary"
            label={t('media.ocr.splitItems')}
            onPress={() => setSplit(true)}
            style={styles.mt}
            testID="receipt-split"
          />
        ) : null}
        <Button
          icon="close" label={t('media.ocr.ignore')}
          variant="ghost"
          onPress={onDismiss}
          style={styles.mt}
        />
      </View>

      <ConfirmSheet
        visible={confirm}
        onClose={() => setConfirm(false)}
        loading={busy}
        title={t('media.ocr.confirmTitle')}
        body={[
          r.merchant ? t('media.ocr.confirmMerchant', { merchant: r.merchant }) : null,
          r.date ? t('media.ocr.confirmDate', { date: formatDayKey(r.date, true) }) : null,
        ]
          .filter(Boolean)
          .join('\n')}
        confirmLabel={t('media.ocr.apply')}
        onConfirm={applyMeta}
      />
      <ReceiptSplitSheet
        visible={split}
        onClose={() => setSplit(false)}
        tx={tx}
        attachment={attachment}
        onDone={onDismiss}
      />
    </Card>
  );
}

type Row = { name: string; amount: string; category_id: string | null };

/** Split a payment by the receipt's items. Parts must add up exactly to the payment amount. */
export function ReceiptSplitSheet({
  visible,
  onClose,
  tx,
  attachment,
  onDone,
}: {
  visible: boolean;
  onClose: () => void;
  tx: Transaction;
  attachment: Attachment & { ocr_json: ParsedReceipt };
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const { t, prefs } = usePrefs();
  const mutate = useMutate();
  const cats = useCategories();
  const [rows, setRows] = useState<Row[]>([]);
  const [picking, setPicking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setRows(
        attachment.ocr_json.items.map(i => ({
          name: i.name,
          amount: paiseToInput(i.amount_paise),
          category_id: tx.category_id,
        })),
      );
    }
  }, [visible, attachment, tx.category_id]);
  const parsed = rows.map(r => parseRupeesToPaise(r.amount) ?? 0);
  const sum = parsed.reduce((s, x) => s + x, 0);
  const diff = tx.amount_paise - sum;
  const valid =
    rows.length > 0 &&
    diff === 0 &&
    rows.every((r, i) => r.name.trim() && parsed[i] > 0);
  const money = (p: number) => (prefs.privacyMode ? MASK : formatPaise(p));
  const catName = (id: string | null) =>
    (id && cats.data?.find((c: Category) => c.id === id)?.name) ||
    t('media.split.category');
  const update = (i: number, patch: Partial<Row>) =>
    setRows(rs => rs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('media.split.title')}
      subtitle={t('media.split.subtitle', { amount: money(tx.amount_paise) })}
      tall
      footer={
        <>
          <Text
            style={[
              type.small,
              styles.mbSm,
              { color: diff === 0 ? colors.moneyIn : colors.warning },
            ]}
            accessibilityLiveRegion="polite"
          >
            {diff === 0
              ? t('media.split.exact')
              : diff > 0
              ? t('media.split.left', { amount: money(diff) })
              : t('media.split.over', { amount: money(-diff) })}
          </Text>
          <BigActionButton
            glyph="check"
            label={t('media.split.save')}
            disabled={!valid}
            testID="receipt-split-save"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              const r = await mutate(
                a =>
                  a.applyReceipt(tx.id, {
                    attachment_id: attachment.id,
                    items: rows.map((x, i) => ({
                      name: x.name.trim(),
                      amount_paise: parsed[i],
                      category_id: x.category_id,
                    })),
                  }),
                { success: t('media.split.saved') },
              );
              setBusy(false);
              if (r) {
                onClose();
                onDone();
              }
            }}
          />
        </>
      }
    >
      {rows.map((r, i) => (
        <View key={i} style={styles.splitRow}>
          <View style={styles.flex}>
            <TextField
              label={t('media.split.itemName')}
              value={r.name}
              onChangeText={v => update(i, { name: v })}
              placeholder={t('media.split.itemName')}
            />
            <Button
              icon="tag" label={catName(r.category_id)}
              variant="ghost"
              onPress={() => setPicking(i)}
            />
          </View>
          <TextField
            label={t('media.split.amountLabel')}
            value={r.amount}
            onChangeText={v => update(i, { amount: v })}
            keyboardType="decimal-pad"
            prefix="₹"
            placeholder="0"
            style={styles.amt}
          />
          <Pressable
            onPress={() => setRows(rs => rs.filter((_, j) => j !== i))}
            accessibilityRole="button"
            accessibilityLabel={t('media.split.removeA11y', { name: r.name || '—' })}
            hitSlop={8}
            style={styles.remove}
          >
            <Icon name="close" size={16} color={colors.textMuted} />
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {t('media.split.remove')}
            </Text>
          </Pressable>
        </View>
      ))}
      {diff > 0 ? (
        <Button
          icon="plus" label={t('media.split.addDifference', { amount: money(diff) })}
          variant="outline"
          onPress={() =>
            setRows(rs => [
              ...rs,
              {
                name: t('media.split.taxes'),
                amount: paiseToInput(diff),
                category_id: tx.category_id,
              },
            ])
          }
        />
      ) : null}
      <Button
        label={t('media.split.addRow')}
        variant="ghost"
        icon="plus"
        onPress={() =>
          setRows(rs => [...rs, { name: '', amount: '', category_id: tx.category_id }])
        }
      />
      <CategoryPickerSheet
        visible={picking !== null}
        allowNone
        onClose={() => setPicking(null)}
        onPick={c => {
          if (picking !== null) {
            update(picking, { category_id: c?.id ?? null });
          }
          setPicking(null);
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs },
  headText: { flex: 1, marginLeft: spacing.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  fieldLabel: { width: 96 },
  fieldValue: { flex: 1, marginRight: spacing.sm },
  actions: { marginTop: spacing.md },
  mt: { marginTop: spacing.sm },
  mbSm: { marginBottom: spacing.sm },
  flex: { flex: 1 },
  splitRow: { flexDirection: 'row', alignItems: 'flex-start' },
  amt: { width: 120, marginLeft: spacing.sm },
  remove: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    marginTop: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  closeText: { marginLeft: spacing.xs },
});
