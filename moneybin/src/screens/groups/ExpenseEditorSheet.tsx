import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { previewSplit, PERCENT_TOTAL } from '../../api/groups/splitMath';
import type {
  Group,
  GroupExpense,
  GroupMember,
  SplitMethod,
} from '../../api/groups/types';
import type { Transaction } from '../../api/types';
import type { StringKey } from '../../i18n';
import {
  Avatar,
  BigActionButton,
  Button,
  Card,
  Chip,
  ErrorState,
  InfoNote,
  ListRow,
  LoadingSkeleton,
  MoreOptions,
  PlainEmptyState,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  TextField,
  TxnList,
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
import { useGroupWords, useMoney } from './common';

const METHODS: { value: SplitMethod; key: StringKey }[] = [
  { value: 'equal', key: 'grp.exp.m.equal' },
  { value: 'exact', key: 'grp.exp.m.exact' },
  { value: 'percent', key: 'grp.exp.m.percent' },
  { value: 'shares', key: 'grp.exp.m.shares' },
];

/** Stored (English) category names, shown with translated words. */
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

/** Steps of the "Add a shared cost" flow. */
const TOTAL = 5;
const STEP_CHECK = 4;
const STEP_DONE = 5;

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

/**
 * Add or change a shared cost, one question per step:
 * what for → how much → who paid → who is it for → check → done.
 * Changing a cost opens straight on the check step (tap a line to change it).
 */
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
  const w = useGroupWords();
  const t = w.t;
  const active = useMemo(
    () => group.members.filter(m => m.status === 'active'),
    [group.members],
  );
  const [step, setStep] = useState(0);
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
  const [saved, setSaved] = useState<{ what: string; amount: number } | null>(
    null,
  );

  // Reset only when the sheet opens (or opens for another cost) — not when the group
  // reloads after saving, so the "done" screen stays on screen.
  const openKey = visible ? editing?.id ?? 'new' : null;
  const latest = useRef({ editing, active, me: group.my_member_id });
  latest.current = { editing, active, me: group.my_member_id };
  useEffect(() => {
    if (!openKey) {
      return;
    }
    const { editing: ed, active: members, me } = latest.current;
    setSaved(null);
    if (ed) {
      setStep(STEP_CHECK);
      setDescription(ed.description);
      setAmountText(paiseToInput(ed.amount_paise));
      setCategory(ed.category_name);
      setMethod(ed.split_method);
      const inc = ed.parts.filter(p => p.owed_paise > 0 || p.split_value);
      setIncluded(new Set(inc.map(p => p.member_id)));
      setValues(
        Object.fromEntries(
          inc.map(p => [
            p.member_id,
            fromSplitValue(ed.split_method, p.split_value),
          ]),
        ),
      );
      const payers = ed.parts.filter(p => p.paid_paise > 0);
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
      setStep(0);
      setDescription('');
      setAmountText('');
      setCategory(null);
      setMethod('equal');
      setIncluded(new Set(members.map(m => m.id)));
      setValues({});
      setPayer(me);
      setPaidText({});
      setLinked(null);
    }
  }, [openKey]);

  const amount = parseRupeesToPaise(amountText) ?? 0;
  const participants = active.filter(m => included.has(m.id));
  const splitValues = participants.map(m =>
    method === 'equal' ? null : toSplitValue(method, values[m.id] ?? ''),
  );
  const preview = previewSplit(amount, method, splitValues);
  const owedById = new Map(participants.map((m, i) => [m.id, preview.owed[i]]));
  const nameOf = (m: GroupMember) => w.who(m.display_name, m.is_me);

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
      ? t('grp.exp.amountBad')
      : linked && amount > linked.amount_paise
      ? t('grp.exp.amountTooBig', { amount: formatPaise(linked.amount_paise) })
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
      return t('grp.exp.needAmount');
    }
    if (preview.valid) {
      return t('grp.exp.addsUp', { amount: money(amount) });
    }
    if (participants.length === 0) {
      return t('grp.exp.pickOne');
    }
    if (method === 'exact' && preview.remainder !== 0) {
      return preview.remainder > 0
        ? t('grp.exp.leftRs', { amount: money(preview.remainder) })
        : t('grp.exp.overRs', { amount: money(-preview.remainder) });
    }
    if (method === 'percent' && preview.remainder !== 0) {
      const pct = Math.abs(preview.remainder) / 100;
      return preview.remainder > 0
        ? t('grp.exp.leftPct', { pct })
        : t('grp.exp.overPct', { pct });
    }
    return t('grp.exp.oneShare');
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
      { success: editing ? t('grp.exp.toastEdit') : t('grp.exp.toastAdd') },
    );
    setBusy(false);
    if (res) {
      setSaved({ what: body.description, amount });
      setStep(STEP_DONE);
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

  const methodLabel = t(METHODS.find(m => m.value === method)!.key);
  const payerSummary = linkedTx
    ? t('grp.exp.payerLinked')
    : payer === 'multiple'
    ? active
        .filter(m => (parseRupeesToPaise(paidText[m.id] ?? '') ?? 0) > 0)
        .map(
          m => `${nameOf(m)} ${money(parseRupeesToPaise(paidText[m.id]) ?? 0)}`,
        )
        .join(', ')
    : nameOf(active.find(m => m.id === payer) ?? active[0]);
  // Where "Back" goes from the check step when changing a cost: just close.
  const nextDisabled = [
    !description.trim(),
    amount <= 0 || !!amountErr,
    !payersOk,
    !preview.valid,
    !canSave,
  ];
  const back = () => setStep(s => Math.max(0, s - 1));
  const footer =
    step < STEP_CHECK ? (
      <StepButtons
        onBack={step > 0 ? back : undefined}
        onNext={() => setStep(step + 1)}
        nextDisabled={nextDisabled[step]}
        nextTestID="group-expense-next"
      />
    ) : step === STEP_CHECK ? (
      <View>
        {editing ? (
          <Text
            style={[type.body, styles.footNote, { color: colors.textMuted }]}
          >
            {t('grp.exp.editNote')}
          </Text>
        ) : null}
        <StepButtons
          onBack={editing ? undefined : back}
          onNext={submit}
          nextLabel={editing ? t('grp.exp.saveEdit') : t('grp.exp.save')}
          nextGlyph="check"
          nextDisabled={!canSave}
          nextLoading={busy}
          nextTestID="group-expense-save"
        />
      </View>
    ) : undefined;

  return (
    <>
      <Sheet
        visible={visible && !picking}
        onClose={onClose}
        title={editing ? t('grp.exp.editTitle') : t('grp.exp.addTitle')}
        subtitle={group.name}
        tall
        footer={footer}
      >
        {step === 0 ? (
          <>
            <StepHeader
              step={1}
              total={TOTAL}
              title={t('grp.exp.forQ')}
              subtitle={t('grp.exp.forHint')}
            />
            {!editing && (
              <Pressable
                onPress={() => (linked ? setLinked(null) : setPicking(true))}
                accessibilityRole="button"
                accessibilityLabel={
                  linked
                    ? t('grp.exp.linkedA11y', { title: txnTitle(linked) })
                    : t('grp.exp.fromPay')
                }
                style={[
                  styles.linkRow,
                  {
                    borderColor: colors.hairlineGold,
                    backgroundColor: colors.goldMuted,
                  },
                ]}
                testID="group-expense-from-payment"
              >
                <Text style={[type.body, styles.flex, { color: colors.text }]}>
                  {linked
                    ? t('grp.exp.linked', {
                        title: txnTitle(linked),
                        date: formatDate(linked.occurred_at),
                      })
                    : t('grp.exp.fromPay')}
                </Text>
                <Text style={[type.bodyStrong, { color: colors.goldLight }]}>
                  {linked ? t('grp.exp.unlink') : t('grp.exp.choose')}
                </Text>
              </Pressable>
            )}
            {linkedTx && (
              <InfoNote tone="gold" text={t('grp.exp.linkedNote')} />
            )}
            <TextField
              label={t('grp.exp.forLabel')}
              value={description}
              onChangeText={setDescription}
              placeholder={t('grp.exp.forPh')}
              autoCapitalize="sentences"
              maxLength={200}
              testID="group-expense-description"
            />
            <Text
              style={[type.label, styles.label, { color: colors.textMuted }]}
            >
              {t('grp.exp.typeLabel')}
            </Text>
            <View style={styles.chips}>
              {CATEGORY_CHOICES.map(c => (
                <Chip
                  key={c}
                  label={catLabel(t, c)}
                  selected={category === c}
                  onPress={() => setCategory(category === c ? null : c)}
                />
              ))}
            </View>
          </>
        ) : step === 1 ? (
          <>
            <StepHeader
              step={2}
              total={TOTAL}
              title={t('grp.exp.amountQ')}
              subtitle={t('grp.exp.amountHint')}
            />
            <TextField
              label={t('grp.exp.amount')}
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              prefix="₹"
              placeholder="0"
              error={amountErr}
              testID="group-expense-amount"
            />
            {linkedTx && (
              <InfoNote tone="gold" text={t('grp.exp.linkedNote')} />
            )}
          </>
        ) : step === 2 ? (
          <>
            <StepHeader
              step={3}
              total={TOTAL}
              title={t('grp.exp.payerQ')}
              subtitle={
                linkedTx ? t('grp.exp.pickHint') : t('grp.exp.payerHint')
              }
            />
            {linkedTx ? (
              <Text style={[type.lead, { color: colors.text }]}>
                ✓ {t('grp.exp.payerLinked')}
              </Text>
            ) : (
              <View style={styles.chips}>
                {active.map(m => (
                  <Chip
                    key={m.id}
                    label={nameOf(m)}
                    selected={payer === m.id}
                    onPress={() => setPayer(m.id)}
                  />
                ))}
                {active.length > 1 && (
                  <Chip
                    icon="group" label={t('grp.exp.many')}
                    accessibilityLabel={t('grp.exp.many')}
                    selected={payer === 'multiple'}
                    onPress={() => setPayer('multiple')}
                  />
                )}
              </View>
            )}
            {payer === 'multiple' && !linkedTx && (
              <View style={styles.block}>
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('grp.exp.manyHint')}
                </Text>
                {active.map(m => (
                  <AmountRow
                    key={m.id}
                    m={m}
                    name={nameOf(m)}
                    value={paidText[m.id] ?? ''}
                    onChange={v => setPaidText(s => ({ ...s, [m.id]: v }))}
                    a11y={t('grp.exp.paidBy', { name: nameOf(m) })}
                  />
                ))}
                <Text
                  style={[
                    type.body,
                    styles.remainder,
                    { color: payersOk ? colors.moneyIn : colors.warning },
                  ]}
                  accessibilityLiveRegion="polite"
                >
                  {payersOk
                    ? t('grp.exp.paidOk')
                    : paidSum < amount
                    ? `${t('grp.exp.paidShort', {
                        amount: money(amount - paidSum),
                      })}`
                    : `${t('grp.exp.paidOver', {
                        amount: money(paidSum - amount),
                      })}`}
                </Text>
              </View>
            )}
          </>
        ) : step === 3 ? (
          <>
            <StepHeader
              step={4}
              total={TOTAL}
              title={t('grp.exp.splitQ')}
              subtitle={
                method === 'equal'
                  ? t('grp.exp.splitHint')
                  : t('grp.exp.splitHintOther')
              }
            />
            <View>
              {active.map(m => {
                const on = included.has(m.id);
                const name = nameOf(m);
                return (
                  <View key={m.id} style={styles.memberRow}>
                    <Pressable
                      onPress={() => toggle(m.id)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={t('grp.exp.include', { name })}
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
                      <Avatar name={m.display_name} size={32} muted={!on} />
                      <Text
                        style={[
                          type.body,
                          styles.memberName,
                          { color: on ? colors.text : colors.textMuted },
                        ]}
                        numberOfLines={2}
                      >
                        {name}
                      </Text>
                    </Pressable>
                    {on && method !== 'equal' && (
                      <TextInput
                        value={values[m.id] ?? ''}
                        onChangeText={v =>
                          setValues(s => ({ ...s, [m.id]: v }))
                        }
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
                        accessibilityLabel={t(
                          method === 'exact'
                            ? 'grp.exp.v.exact'
                            : method === 'percent'
                            ? 'grp.exp.v.percent'
                            : 'grp.exp.v.shares',
                          { name },
                        )}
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
                        type.body,
                        styles.owed,
                        { color: on ? colors.text : colors.textMuted },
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
                  type.body,
                  styles.remainder,
                  { color: preview.valid ? colors.moneyIn : colors.warning },
                ]}
                accessibilityLiveRegion="polite"
                testID="group-split-remainder"
              >
                {preview.valid || amount <= 0
                  ? remainderLine
                  : `${remainderLine}`}
              </Text>
              {method !== 'equal' && participants.length > 0 && (
                <Button
                  label={t('grp.exp.fill')}
                  size="sm"
                  variant="outline"
                  onPress={fillEvenly}
                />
              )}
            </View>
            <MoreOptions
              label={t('grp.exp.how')}
              initiallyOpen={method !== 'equal'}
              testID="group-expense-how"
            >
              <Text
                style={[
                  type.label,
                  styles.labelTop,
                  { color: colors.textMuted },
                ]}
              >
                {t('grp.exp.howLabel')}
              </Text>
              <View style={styles.chips}>
                {METHODS.map(m => (
                  <Chip
                    key={m.value}
                    label={t(m.key)}
                    selected={method === m.value}
                    onPress={() => {
                      setMethod(m.value);
                      setValues({});
                    }}
                  />
                ))}
              </View>
              {method === 'shares' ? (
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('grp.exp.m.sharesHint')}
                </Text>
              ) : null}
            </MoreOptions>
          </>
        ) : step === STEP_CHECK ? (
          <>
            <StepHeader
              step={TOTAL}
              total={TOTAL}
              title={t('grp.exp.checkQ')}
              subtitle={t('grp.exp.checkHint')}
            />
            <Card padded={false} style={styles.list}>
              <ListRow
                title={description.trim() || t('grp.exp.notGiven')}
                subtitle={t('grp.exp.forLabel')}
                chevron
                onPress={() => setStep(0)}
              />
              <ListRow
                title={category ? catLabel(t, category) : t('grp.exp.notGiven')}
                subtitle={t('grp.exp.rowType')}
                chevron
                onPress={() => setStep(0)}
              />
              <ListRow
                title={amount > 0 ? money(amount) : t('grp.exp.notGiven')}
                subtitle={t('grp.exp.amount')}
                chevron
                onPress={() => setStep(1)}
              />
              <ListRow
                title={payerSummary}
                subtitle={t('grp.exp.rowPayer')}
                chevron
                onPress={() => setStep(2)}
              />
              <ListRow
                title={t('grp.exp.rowSplitVal', {
                  names: participants.map(nameOf).join(', '),
                  how: methodLabel,
                })}
                subtitle={t('grp.exp.rowSplit')}
                chevron
                divider={false}
                onPress={() => setStep(3)}
              />
            </Card>
            <Text
              style={[type.label, styles.label, { color: colors.textMuted }]}
            >
              {t('grp.exp.parts')}
            </Text>
            {participants.map(m => (
              <View key={m.id} style={styles.partRow}>
                <Text
                  style={[type.body, styles.flex, { color: colors.text }]}
                  numberOfLines={2}
                >
                  {nameOf(m)}
                </Text>
                <Text style={[type.bodyStrong, { color: colors.text }]}>
                  {money(owedById.get(m.id) ?? 0)}
                </Text>
              </View>
            ))}
            {!preview.valid || !payersOk ? (
              <InfoNote
                tone="warning"
                text={!payersOk ? t('grp.exp.manyHint') : remainderLine}
              />
            ) : null}
          </>
        ) : saved ? (
          <SuccessPanel
            title={editing ? t('grp.exp.savedEdit') : t('grp.exp.savedAdd')}
            sentence={t('grp.exp.savedSentence', {
              what: saved.what,
              amount: money(saved.amount),
            })}
          >
            <BigActionButton
              glyph="checkCircle"
              label={t('grp.done')}
              onPress={onClose}
              testID="group-expense-done"
            />
          </SuccessPanel>
        ) : null}
      </Sheet>
      <PaymentPickerSheet
        visible={visible && picking}
        onClose={() => setPicking(false)}
        onPick={tx => {
          setLinked(tx);
          setAmountText(paiseToInput(tx.amount_paise));
          if (!description.trim()) {
            setDescription(tx.note || tx.category_name || txnTitle(tx));
          }
          if (!category && tx.category_name) {
            setCategory(tx.category_name);
          }
          setPayer(group.my_member_id);
          setPicking(false);
        }}
      />
    </>
  );
}

/** Translated label for a stored category name (unknown names are shown as they are). */
function catLabel(
  t: (k: StringKey, v?: Record<string, string | number>) => string,
  c: string,
): string {
  return CATEGORY_CHOICES.includes(c) ? t(`grp.cat.${c}` as StringKey) : c;
}

function AmountRow({
  m,
  name,
  value,
  onChange,
  a11y,
}: {
  m: GroupMember;
  name: string;
  value: string;
  onChange: (v: string) => void;
  a11y: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.memberRow}>
      <View style={styles.memberToggle}>
        <Avatar name={m.display_name} size={32} />
        <Text
          style={[type.body, styles.memberName, { color: colors.text }]}
          numberOfLines={2}
        >
          {name}
        </Text>
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="₹0"
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={a11y}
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

/** Pick one of your own money-paid payments to add to the group (E03). */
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
  const { t } = useGroupWords();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('grp.exp.pickTitle')}
      tall
    >
      <Text style={[type.body, styles.pickerHint, { color: colors.textMuted }]}>
        {t('grp.exp.pickHint')}
      </Text>
      {visible ? <PaymentList onPick={onPick} /> : null}
    </Sheet>
  );
}

function PaymentList({ onPick }: { onPick: (t: Transaction) => void }) {
  const { t } = useGroupWords();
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
  const items = (txs.data?.items ?? []).filter(tx => !tx.merged_into_id);
  if (items.length === 0) {
    return <PlainEmptyState glyph="inbox" title={t('grp.exp.pickNone')} />;
  }
  return (
    <TxnList>
      {items.map(tx => (
        <TxnRow
          key={tx.id}
          t={tx}
          showDate={formatDate(tx.occurred_at)}
          onPress={() => onPick(tx)}
        />
      ))}
    </TxnList>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  label: { marginTop: spacing.lg, marginBottom: spacing.sm },
  labelTop: { marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  block: { marginTop: spacing.md },
  list: { paddingHorizontal: spacing.lg },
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
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  checkMark: { fontSize: 17, fontWeight: '700' },
  memberName: { marginLeft: spacing.sm, flexShrink: 1 },
  valueInput: {
    ...type.body,
    width: 96,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    marginLeft: spacing.sm,
  },
  owed: {
    width: 88,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    marginLeft: spacing.sm,
  },
  remainderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: spacing.sm,
    minHeight: MIN_TOUCH,
    gap: spacing.sm,
  },
  remainder: { fontWeight: '600', flexShrink: 1 },
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: spacing.md,
  },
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
