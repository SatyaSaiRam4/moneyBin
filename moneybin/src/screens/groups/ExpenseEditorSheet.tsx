import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { previewSplit, PERCENT_TOTAL } from '../../api/groups/splitMath';
import type {
  Group,
  GroupExpense,
  GroupMember,
  SplitMethod,
} from '../../api/groups/types';
import type { Transaction } from '../../api/types';
import {
  Avatar,
  Button,
  Chip,
  ErrorState,
  InfoNote,
  LoadingSkeleton,
  SegmentedControl,
  Sheet,
  TextField,
  TxnRow,
} from '../../components';
import { useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, radii, spacing, type, useTheme } from '../../theme';
import { formatDate } from '../../utils/date';
import { txnTitle } from '../../utils/labels';
import {
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { useMoney } from './common';

const METHODS: { value: SplitMethod; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'exact', label: 'Exact ₹' },
  { value: 'percent', label: '%' },
  { value: 'shares', label: 'Shares' },
];

const CATEGORY_CHOICES = [
  'Food',
  'Groceries',
  'Travel',
  'Rent',
  'Bills',
  'Shopping',
  'Entertainment',
  'Petrol',
  'Other',
];

/** Text value -> numeric split value (exact: paise; percent: basis points; shares: count). */
export function toSplitValue(method: SplitMethod, text: string): number | null {
  const t = text.trim();
  if (!t) {
    return null;
  }
  if (method === 'exact') {
    return parseRupeesToPaise(t);
  }
  if (method === 'percent') {
    if (!/^\d+(\.\d{0,2})?$/.test(t)) {
      return null;
    }
    return Math.round(parseFloat(t) * 100);
  }
  return /^\d+$/.test(t) ? parseInt(t, 10) : null;
}

function fromSplitValue(method: SplitMethod, v: number | null): string {
  if (v === null) {
    return '';
  }
  if (method === 'exact') {
    return paiseToInput(v);
  }
  if (method === 'percent') {
    return String(v / 100);
  }
  return String(v);
}

/** Add or edit a group expense: payer(s), split method and a live "adds up" indicator. */
export function ExpenseEditorSheet({
  group,
  visible,
  onClose,
  editing,
}: {
  group: Group;
  visible: boolean;
  onClose: () => void;
  editing?: GroupExpense | null;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const money = useMoney();
  const active = useMemo(
    () => group.members.filter(m => m.status === 'active'),
    [group.members],
  );
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [method, setMethod] = useState<SplitMethod>('equal');
  const [included, setIncluded] = useState<Set<string>>(new Set());
  const [values, setValues] = useState<Record<string, string>>({});
  const [payer, setPayer] = useState<string | 'multiple'>(group.my_member_id);
  const [paidText, setPaidText] = useState<Record<string, string>>({});
  const [linked, setLinked] = useState<Transaction | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (editing) {
      setDescription(editing.description);
      setAmountText(paiseToInput(editing.amount_paise));
      setCategory(editing.category_name);
      setMethod(editing.split_method);
      const inc = editing.parts.filter(p => p.owed_paise > 0 || p.split_value);
      setIncluded(new Set(inc.map(p => p.member_id)));
      setValues(
        Object.fromEntries(
          inc.map(p => [
            p.member_id,
            fromSplitValue(editing.split_method, p.split_value),
          ]),
        ),
      );
      const payers = editing.parts.filter(p => p.paid_paise > 0);
      if (payers.length === 1) {
        setPayer(payers[0].member_id);
        setPaidText({});
      } else {
        setPayer('multiple');
        setPaidText(
          Object.fromEntries(
            payers.map(p => [p.member_id, paiseToInput(p.paid_paise)]),
          ),
        );
      }
      setLinked(null);
    } else {
      setDescription('');
      setAmountText('');
      setCategory(null);
      setMethod('equal');
      setIncluded(new Set(active.map(m => m.id)));
      setValues({});
      setPayer(group.my_member_id);
      setPaidText({});
      setLinked(null);
    }
  }, [visible, editing, active, group.my_member_id]);

  const amount = parseRupeesToPaise(amountText) ?? 0;
  const participants = active.filter(m => included.has(m.id));
  const splitValues = participants.map(m =>
    method === 'equal' ? null : toSplitValue(method, values[m.id] ?? ''),
  );
  const preview = previewSplit(amount, method, splitValues);
  const owedById = new Map(participants.map((m, i) => [m.id, preview.owed[i]]));

  const payerList =
    payer === 'multiple'
      ? active
          .map(m => ({
            member_id: m.id,
            amount_paise: parseRupeesToPaise(paidText[m.id] ?? '') ?? 0,
          }))
          .filter(p => p.amount_paise > 0)
      : [{ member_id: payer, amount_paise: amount }];
  const paidSum = payerList.reduce((a, p) => a + p.amount_paise, 0);
  const payersOk = payer !== 'multiple' || paidSum === amount;
  const linkedTx = editing?.transaction_id ?? linked?.id ?? null;
  const amountErr =
    amountText.trim() && amount <= 0
      ? 'Enter an amount like 1250'
      : linked && amount > linked.amount_paise
      ? `Can't be more than the payment (${formatPaise(linked.amount_paise)})`
      : null;
  const canSave =
    description.trim().length > 0 &&
    amount > 0 &&
    !amountErr &&
    preview.valid &&
    payersOk &&
    !busy;

  const remainderLine = (() => {
    if (amount <= 0) {
      return null;
    }
    if (method === 'exact' && preview.remainder !== 0) {
      return preview.remainder > 0
        ? `${money(preview.remainder)} left to assign`
        : `${money(-preview.remainder)} over the total`;
    }
    if (method === 'percent' && preview.remainder !== 0) {
      const pct = Math.abs(preview.remainder) / 100;
      return preview.remainder > 0
        ? `${pct}% left to assign`
        : `${pct}% over 100%`;
    }
    if (!preview.valid) {
      return preview.message;
    }
    return null;
  })();

  const submit = async () => {
    const splits = participants.map((m, i) => ({
      member_id: m.id,
      ...(method === 'equal' ? {} : { value: splitValues[i] ?? 0 }),
    }));
    const body = {
      description: description.trim(),
      amount_paise: amount,
      category_name: category,
      split_method: method,
      splits,
      ...(linkedTx ? {} : { payers: payerList }),
    };
    setBusy(true);
    const res = await mutate(
      api =>
        editing
          ? api.groups.updateExpense(group.id, editing.id, body)
          : api.groups.addExpense(group.id, {
              ...body,
              ...(linked ? { transaction_id: linked.id } : {}),
            }),
      { success: editing ? 'Expense updated' : 'Expense added' },
    );
    setBusy(false);
    if (res) {
      onClose();
    }
  };

  const toggle = (id: string) =>
    setIncluded(s => {
      const n = new Set(s);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });

  const fillEvenly = () => {
    if (method === 'percent' && participants.length) {
      const each = Math.floor(PERCENT_TOTAL / participants.length);
      setValues(
        Object.fromEntries(
          participants.map((m, i) => [
            m.id,
            String(
              (i === 0
                ? PERCENT_TOTAL - each * (participants.length - 1)
                : each) / 100,
            ),
          ]),
        ),
      );
    } else if (method === 'shares') {
      setValues(Object.fromEntries(participants.map(m => [m.id, '1'])));
    } else if (method === 'exact') {
      setValues(
        Object.fromEntries(
          participants.map(m => [m.id, paiseToInput(owedById.get(m.id) ?? 0)]),
        ),
      );
    }
  };

  return (
    <>
      <Sheet
        visible={visible && !picking}
        onClose={onClose}
        title={editing ? 'Edit expense' : 'Add expense'}
        subtitle={group.name}
        tall
        footer={
          <View>
            {editing ? (
              <Text
                style={[
                  type.caption,
                  styles.footNote,
                  { color: colors.textFaint },
                ]}
              >
                Members who share this expense will be asked to confirm the
                change.
              </Text>
            ) : null}
            <Button
              label={editing ? 'Save changes' : 'Add expense'}
              disabled={!canSave}
              loading={busy}
              onPress={submit}
              testID="group-expense-save"
            />
          </View>
        }
      >
        {!editing && (
          <Pressable
            onPress={() => (linked ? setLinked(null) : setPicking(true))}
            accessibilityRole="button"
            accessibilityLabel={
              linked
                ? `Linked to ${txnTitle(linked)}. Tap to unlink`
                : 'Add from one of your payments'
            }
            style={[
              styles.linkRow,
              {
                borderColor: colors.hairlineGold,
                backgroundColor: colors.goldMuted,
              },
            ]}
          >
            <Text style={[type.small, { color: colors.goldLight }]}>
              {linked
                ? `From your payment · ${txnTitle(linked)} · ${formatDate(
                    linked.occurred_at,
                  )}`
                : 'Already paid? Add it from your payments'}
            </Text>
            <Text style={[type.small, { color: colors.goldLight }]}>
              {linked ? 'Unlink' : 'Choose'}
            </Text>
          </Pressable>
        )}
        {linkedTx && (
          <InfoNote
            tone="gold"
            text="Your reports will count only your share of this payment, not the full amount."
          />
        )}
        <TextField
          label="What was it for?"
          value={description}
          onChangeText={setDescription}
          placeholder="e.g. Dinner at Britto's"
          autoCapitalize="sentences"
          maxLength={200}
          testID="group-expense-description"
        />
        <TextField
          label="Amount"
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="decimal-pad"
          prefix="₹"
          placeholder="0"
          error={amountErr}
          testID="group-expense-amount"
        />
        <View style={styles.chips}>
          {CATEGORY_CHOICES.map(c => (
            <Chip
              key={c}
              label={c}
              compact
              selected={category === c}
              onPress={() => setCategory(category === c ? null : c)}
            />
          ))}
        </View>

        <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
          Paid by
        </Text>
        {linkedTx ? (
          <Text style={[type.body, { color: colors.text }]}>
            You (from your payment)
          </Text>
        ) : (
          <View style={styles.chips}>
            {active.map(m => (
              <Chip
                key={m.id}
                label={m.is_me ? 'You' : m.display_name}
                selected={payer === m.id}
                onPress={() => setPayer(m.id)}
              />
            ))}
            {active.length > 1 && (
              <Chip
                label="Multiple people"
                selected={payer === 'multiple'}
                onPress={() => setPayer('multiple')}
              />
            )}
          </View>
        )}
        {payer === 'multiple' && !linkedTx && (
          <View style={styles.block}>
            {active.map(m => (
              <AmountRow
                key={m.id}
                m={m}
                value={paidText[m.id] ?? ''}
                onChange={v => setPaidText(s => ({ ...s, [m.id]: v }))}
                suffix="₹"
              />
            ))}
            <Text
              style={[
                type.small,
                styles.remainder,
                { color: payersOk ? colors.moneyIn : colors.warning },
              ]}
              accessibilityLiveRegion="polite"
            >
              {payersOk
                ? '✓ Payments add up'
                : paidSum < amount
                ? `${money(amount - paidSum)} still unpaid`
                : `${money(paidSum - amount)} more than the total`}
            </Text>
          </View>
        )}

        <Text style={[type.label, styles.label, { color: colors.textMuted }]}>
          Split
        </Text>
        <SegmentedControl
          options={METHODS}
          value={method}
          onChange={m => {
            setMethod(m);
            setValues({});
          }}
          accessibilityLabel="Split method"
        />
        <View style={styles.block}>
          {active.map(m => {
            const on = included.has(m.id);
            return (
              <View key={m.id} style={styles.memberRow}>
                <Pressable
                  onPress={() => toggle(m.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Include ${
                    m.is_me ? 'you' : m.display_name
                  }`}
                  style={styles.memberToggle}
                >
                  <View
                    style={[
                      styles.check,
                      {
                        borderColor: on ? colors.gold : colors.borderStrong,
                        backgroundColor: on ? colors.gold : colors.surface,
                      },
                    ]}
                  >
                    {on && (
                      <Text
                        style={[styles.checkMark, { color: colors.onGold }]}
                      >
                        ✓
                      </Text>
                    )}
                  </View>
                  <Avatar name={m.display_name} size={30} muted={!on} />
                  <Text
                    style={[
                      type.body,
                      styles.memberName,
                      { color: on ? colors.text : colors.textFaint },
                    ]}
                    numberOfLines={1}
                  >
                    {m.is_me ? 'You' : m.display_name}
                  </Text>
                </Pressable>
                {on && method !== 'equal' && (
                  <TextInput
                    value={values[m.id] ?? ''}
                    onChangeText={v => setValues(s => ({ ...s, [m.id]: v }))}
                    keyboardType={
                      method === 'shares' ? 'number-pad' : 'decimal-pad'
                    }
                    placeholder={
                      method === 'exact'
                        ? '₹0'
                        : method === 'percent'
                        ? '0%'
                        : '1'
                    }
                    placeholderTextColor={colors.textFaint}
                    accessibilityLabel={`${
                      method === 'exact'
                        ? 'Amount'
                        : method === 'percent'
                        ? 'Percent'
                        : 'Shares'
                    } for ${m.is_me ? 'you' : m.display_name}`}
                    style={[
                      styles.valueInput,
                      {
                        color: colors.text,
                        borderColor: colors.borderStrong,
                        backgroundColor: colors.surface2,
                      },
                    ]}
                  />
                )}
                <Text
                  style={[
                    type.small,
                    styles.owed,
                    { color: on ? colors.textMuted : colors.textFaint },
                  ]}
                >
                  {on && amount > 0 ? money(owedById.get(m.id) ?? 0) : '—'}
                </Text>
              </View>
            );
          })}
        </View>
        <View style={styles.remainderRow}>
          <Text
            style={[
              type.small,
              styles.remainder,
              { color: preview.valid ? colors.moneyIn : colors.warning },
            ]}
            accessibilityLiveRegion="polite"
            testID="group-split-remainder"
          >
            {amount <= 0
              ? 'Enter the amount to see the split'
              : preview.valid
              ? `✓ Adds up to ${money(amount)}`
              : remainderLine}
          </Text>
          {method !== 'equal' && participants.length > 0 && (
            <Button
              label="Fill evenly"
              size="sm"
              variant="ghost"
              onPress={fillEvenly}
            />
          )}
        </View>
      </Sheet>
      <PaymentPickerSheet
        visible={visible && picking}
        onClose={() => setPicking(false)}
        onPick={t => {
          setLinked(t);
          setAmountText(paiseToInput(t.amount_paise));
          if (!description.trim()) {
            setDescription(t.note || t.category_name || txnTitle(t));
          }
          if (!category && t.category_name) {
            setCategory(t.category_name);
          }
          setPayer(group.my_member_id);
          setPicking(false);
        }}
      />
    </>
  );
}

function AmountRow({
  m,
  value,
  onChange,
  suffix,
}: {
  m: GroupMember;
  value: string;
  onChange: (v: string) => void;
  suffix: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.memberRow}>
      <View style={styles.memberToggle}>
        <Avatar name={m.display_name} size={30} />
        <Text
          style={[type.body, styles.memberName, { color: colors.text }]}
          numberOfLines={1}
        >
          {m.is_me ? 'You' : m.display_name}
        </Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder={`${suffix}0`}
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={`Paid by ${m.is_me ? 'you' : m.display_name}`}
        style={[
          styles.valueInput,
          {
            color: colors.text,
            borderColor: colors.borderStrong,
            backgroundColor: colors.surface2,
          },
        ]}
      />
    </View>
  );
}

/** Pick one of your own outgoing payments to add to the group (E03). */
function PaymentPickerSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (t: Transaction) => void;
}) {
  const { colors } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title="Choose a payment" tall>
      <Text
        style={[type.small, styles.pickerHint, { color: colors.textMuted }]}
      >
        You paid it, so you're the payer. Your reports will count only your
        share.
      </Text>
      {visible ? <PaymentList onPick={onPick} /> : null}
    </Sheet>
  );
}

function PaymentList({ onPick }: { onPick: (t: Transaction) => void }) {
  const { colors } = useTheme();
  const txs = useQuery(
    api =>
      api.listTransactions({ direction: 'out', status: 'success', limit: 40 }),
    [],
  );
  if (txs.loading) {
    return <LoadingSkeleton hero={false} rows={4} />;
  }
  if (txs.error && !txs.data) {
    return <ErrorState error={txs.error} onRetry={txs.reload} compact />;
  }
  const items = (txs.data?.items ?? []).filter(t => !t.merged_into_id);
  if (items.length === 0) {
    return (
      <Text style={[type.small, { color: colors.textFaint }]}>
        No outgoing payments yet.
      </Text>
    );
  }
  return (
    <>
      {items.map(t => (
        <TxnRow
          key={t.id}
          t={t}
          showDate={formatDate(t.occurred_at)}
          onPress={() => onPick(t)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: spacing.lg, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  block: { marginTop: spacing.sm },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH + 4,
  },
  memberToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  checkMark: { fontSize: 13, fontWeight: '700' },
  memberName: { marginLeft: spacing.sm, flexShrink: 1 },
  valueInput: {
    width: 84,
    height: 38,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    marginLeft: spacing.sm,
  },
  owed: {
    width: 84,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    marginLeft: spacing.sm,
  },
  remainderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    minHeight: MIN_TOUCH,
  },
  remainder: { fontWeight: '600', flexShrink: 1 },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    minHeight: MIN_TOUCH,
    gap: spacing.sm,
  },
  footNote: { marginBottom: spacing.sm, textAlign: 'center' },
  pickerHint: { marginBottom: spacing.md },
});
