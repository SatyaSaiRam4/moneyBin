import type { IconName } from '../../components/Icon';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  Cadence,
  Recurring,
  RecurringType,
  SafeToSpend,
} from '../../api/types';
import {
  AmountText,
  Badge,
  BarChart,
  BigActionButton,
  BreakdownList,
  Button,
  Card,
  Chip,
  ErrorState,
  KeyValue,
  ListRow,
  LoadingSkeleton,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  SwitchRow,
  TextField,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useApi } from '../../state/SessionContext';
import { errorMessage, useMutate, useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  daysInMonth,
  formatDayKey,
  isDayKey,
  istDayKey,
  monthLabel,
  weekdayShort,
} from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { useMoneyText } from '../insights/widgets';
import { ConfirmSheet } from '../shared/Pickers';
import { CheckLine } from './BudgetsGoals';

// ---------------- Safe to spend (daily spending money) ----------------

const S_TOTAL = 5;

export function SafeToSpendScreen() {
  const t = useT();
  const api = useApi();
  const money = useMoneyText();
  const { prefs, update } = usePrefs();
  const { colors } = useTheme();
  const saved = prefs.safeToSpend;
  const [available, setAvailable] = useState(
    saved ? paiseToInput(saved.available) : '',
  );
  const [essentials, setEssentials] = useState(
    saved ? paiseToInput(saved.essentials) : '',
  );
  const [savings, setSavings] = useState(
    saved ? paiseToInput(saved.savings) : '',
  );
  const [buffer, setBuffer] = useState(saved ? paiseToInput(saved.buffer) : '');
  const [result, setResult] = useState<SafeToSpend | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  // Coming back with saved numbers? Start on the check step.
  const [step, setStep] = useState(saved ? S_TOTAL - 1 : 0);

  const p = (x: string) => (x.trim() ? parseRupeesToPaise(x) : 0);
  const vals = {
    available: p(available),
    essentials: p(essentials),
    savings: p(savings),
    buffer: p(buffer),
  };
  const invalid = Object.values(vals).some(v => v === null || (v ?? 0) < 0);

  const calculate = async () => {
    if (invalid) {
      return;
    }
    const v = vals as Record<keyof typeof vals, number>;
    setLoading(true);
    setError(null);
    try {
      const r = await api.getSafeToSpend({
        available_paise: v.available,
        essentials_paise: v.essentials,
        savings_paise: v.savings,
        buffer_paise: v.buffer,
      });
      setResult(r);
      update({ safeToSpend: v });
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  const fields: {
    key: keyof typeof vals;
    q: StringKey;
    hint: StringKey;
    kv: StringKey;
    value: string;
    set: (v: string) => void;
  }[] = [
    {
      key: 'available',
      q: 'plan.s.q.available',
      hint: 'plan.s.q.availableHint',
      kv: 'plan.s.kv.available',
      value: available,
      set: setAvailable,
    },
    {
      key: 'essentials',
      q: 'plan.s.q.essentials',
      hint: 'plan.s.q.essentialsHint',
      kv: 'plan.s.kv.essentials',
      value: essentials,
      set: setEssentials,
    },
    {
      key: 'savings',
      q: 'plan.s.q.savings',
      hint: 'plan.s.q.savingsHint',
      kv: 'plan.s.kv.savings',
      value: savings,
      set: setSavings,
    },
    {
      key: 'buffer',
      q: 'plan.s.q.buffer',
      hint: 'plan.s.q.bufferHint',
      kv: 'plan.s.kv.buffer',
      value: buffer,
      set: setBuffer,
    },
  ];
  const f = fields[step];

  return (
    <Screen
      back
      title={t('plan.s.title')}
      subtitle={t('plan.s.sub')}
      guide={{
        key: 'safe',
        steps: [
          { glyph: 'cash', text: t('plan.s.guide.1') },
          { glyph: 'receipt', text: t('plan.s.guide.2') },
          { glyph: 'calendar', text: t('plan.s.guide.3') },
        ],
      }}
    >
      {result ? (
        <>
          <Card
            variant="gold"
            accessibilityLabel={t('plan.s.resultA11y', {
              amount: money(result.safe_daily_paise),
              n: result.remaining_days,
            })}
          >
            <Text style={[type.body, { color: colors.gold }]}>
              {t('plan.s.perDay')}
            </Text>
            <AmountText
              paise={result.safe_daily_paise}
              size="hero"
              arrow={false}
              decimals="never"
              color={
                result.safe_daily_paise > 0 ? colors.text : colors.moneyOut
              }
            />
            <Text style={[type.body, { color: colors.textMuted }]}>
              {result.remaining_days === 1
                ? t('plan.s.daysOne')
                : t('plan.s.days', { n: result.remaining_days })}
            </Text>
            {result.safe_daily_paise === 0 ? (
              <Text
                style={[type.body, styles.mtSm, { color: colors.moneyOut }]}
              >
                {t('plan.s.zero')}
              </Text>
            ) : null}
          </Card>
          <BigActionButton
            glyph="edit"
            variant="secondary"
            label={t('plan.s.change')}
            onPress={() => {
              setResult(null);
              setStep(S_TOTAL - 1);
            }}
            testID="safe-change"
            style={styles.mt}
          />
          <SectionHeader title={t('plan.s.how')} />
          <Card>
            <KeyValue
              label={t('plan.s.r.available')}
              value={money(result.available_paise)}
            />
            <KeyValue
              label={t('plan.s.r.essentials')}
              value={money(result.essentials_paise)}
            />
            <KeyValue
              label={t('plan.s.r.bills')}
              value={money(result.obligations_paise)}
            />
            <KeyValue
              label={t('plan.s.r.savings')}
              value={money(result.savings_paise)}
            />
            <KeyValue
              label={t('plan.s.r.buffer')}
              value={money(result.buffer_paise)}
            />
            <KeyValue
              label={t('plan.s.r.days', { n: result.remaining_days })}
              value={money(result.safe_daily_paise)}
            />
          </Card>
          <SectionHeader title={t('plan.s.assumptions')} />
          {result.assumptions.map(x => (
            <View key={x} style={styles.bullet}>
              <Text style={[type.body, { color: colors.gold }]}>• </Text>
              <Text
                style={[type.body, styles.flex, { color: colors.textMuted }]}
              >
                {x}
              </Text>
            </View>
          ))}
        </>
      ) : f ? (
        <>
          <StepHeader
            step={step + 1}
            total={S_TOTAL}
            title={t(f.q)}
            subtitle={t(f.hint)}
          />
          <TextField
            label={t(f.kv)}
            value={f.value}
            onChangeText={f.set}
            keyboardType="decimal-pad"
            prefix="₹"
            error={vals[f.key] === null ? t('plan.s.bad') : null}
            testID={`safe-${f.key}`}
          />
          <StepButtons
            onBack={step > 0 ? () => setStep(step - 1) : undefined}
            onNext={() => setStep(step + 1)}
            nextDisabled={
              vals[f.key] === null || (f.key === 'available' && !vals.available)
            }
            nextTestID="safe-next"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={S_TOTAL}
            total={S_TOTAL}
            title={t('plan.s.q.check')}
            subtitle={t('plan.tapToChange')}
          />
          <Card padded={false} style={styles.listCard}>
            {fields.map((x, i) => (
              <CheckLine
                key={x.key}
                label={t(x.kv)}
                value={money(vals[x.key] ?? 0)}
                onPress={() => setStep(i)}
                last={i === fields.length - 1}
              />
            ))}
          </Card>
          {error ? (
            <ErrorState error={error} onRetry={calculate} compact />
          ) : null}
          <StepButtons
            onBack={() => setStep(S_TOTAL - 2)}
            onNext={calculate}
            nextLabel={t('plan.s.calc')}
            nextGlyph="calculator"
            nextLoading={loading}
            nextDisabled={invalid || !vals.available}
            nextTestID="safe-calc"
          />
        </>
      )}
    </Screen>
  );
}

// ---------------- Recurring (regular bills) ----------------

export function RecurringScreen() {
  const t = useT();
  const list = useQuery(api => api.listRecurring(), []);
  const { colors } = useTheme();
  const money = useMoneyText();
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const mutate = useMutate();
  const today = istDayKey(new Date());
  return (
    <Screen
      back
      title={t('plan.r.title')}
      subtitle={t('plan.r.sub')}
      guide={{
        key: 'recurring',
        steps: [
          { glyph: 'receipt', text: t('plan.r.guide.1') },
          { glyph: 'calendar', text: t('plan.r.guide.2') },
          { glyph: 'edit', text: t('plan.r.guide.3') },
        ],
      }}
      refreshing={list.refreshing}
      onRefresh={list.refetch}
    >
      <QueryView query={list}>
        {items =>
          items.length === 0 ? (
            <PlainEmptyState
              glyph="receipt"
              title={t('plan.r.emptyTitle')}
              body={t('plan.r.emptyBody')}
              actionLabel={t('plan.r.new')}
              actionGlyph="plus"
              onAction={() => setEditing('new')}
              testID="recurring-empty"
            />
          ) : (
            <>
              <BigActionButton
                glyph="plus"
                label={t('plan.r.new')}
                onPress={() => setEditing('new')}
                testID="recurring-new"
                style={styles.mb}
              />
              <Card padded={false} style={styles.listCard}>
                {items.map((r, i) => {
                  const soon = r.next_due <= addDaysToKey(today, 7);
                  const when = r.active
                    ? t('plan.r.due', { date: formatDayKey(r.next_due, true) })
                    : t('plan.r.paused');
                  const cad = t(`plan.r.cad.${r.cadence}` as StringKey);
                  return (
                    <ListRow
                      key={r.id}
                      title={r.name}
                      subtitle={`${when} · ${cad}`}
                      accessibilityLabel={t('plan.r.rowA11y', {
                        name: r.name,
                        amount: money(r.amount_paise),
                        when,
                        cadence: cad,
                      })}
                      right={
                        <View style={styles.right}>
                          <AmountText
                            paise={r.amount_paise}
                            size="sm"
                            muted={!r.active}
                          />
                          {r.active && soon ? (
                            <Badge
                              icon="clock" label={t('plan.r.soon')}
                              tone="warning"
                            />
                          ) : null}
                        </View>
                      }
                      onPress={() => setEditing(r)}
                      onLongPress={() =>
                        mutate(
                          api =>
                            api.updateRecurring(r.id, { active: !r.active }),
                          {
                            success: t(
                              r.active ? 'plan.r.pausedT' : 'plan.r.resumedT',
                            ),
                          },
                        )
                      }
                      divider={i < items.length - 1}
                    />
                  );
                })}
              </Card>
              <Text
                style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
              >
                {t('plan.r.hintText')}
              </Text>
            </>
          )
        }
      </QueryView>
      <RecurringSheet item={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const R_TYPES: RecurringType[] = ['bill', 'emi', 'card_bill', 'subscription'];
const R_GLYPH: Record<RecurringType, IconName> = {
  bill: 'receipt',
  emi: 'bank',
  card_bill: 'wallet',
  subscription: 'tag',
};
const CADENCES: Cadence[] = ['monthly', 'weekly', 'yearly'];

/**
 * New / change regular bill, one question per step:
 * name → kind → amount → how often → next due → (loan details, EMI only) → check → saved.
 * Changing an existing bill opens on the check step (with pause and delete).
 */
export function RecurringSheet({
  item,
  onClose,
}: {
  item: Recurring | 'new' | null;
  onClose: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const mutate = useMutate();
  const existing = item && item !== 'new' ? item : null;
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [cadence, setCadence] = useState<Cadence>('monthly');
  const [due, setDue] = useState('');
  const [active, setActive] = useState(true);
  const [rtype, setRtype] = useState<RecurringType>('bill');
  const [principal, setPrincipal] = useState('');
  const [tenure, setTenure] = useState('');
  const [start, setStart] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const emi = rtype === 'emi';
  // 0 name, 1 kind, 2 amount, 3 cadence, 4 due, 5 loan (EMI only), 6 check
  const steps = emi ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 6];
  const total = steps.length;
  const idx = steps.indexOf(step);
  const go = (d: number) =>
    setStep(steps[Math.min(total - 1, Math.max(0, idx + d))]);
  useEffect(() => {
    if (item) {
      setRtype(existing?.type ?? 'bill');
      setPrincipal(
        existing?.principal_paise ? paiseToInput(existing.principal_paise) : '',
      );
      setTenure(existing?.tenure_months ? String(existing.tenure_months) : '');
      setStart(existing?.start_date ?? '');
      setName(existing?.name ?? '');
      setAmount(existing ? paiseToInput(existing.amount_paise) : '');
      setCadence(existing?.cadence ?? 'monthly');
      setDue(existing?.next_due ?? istDayKey(new Date()));
      setActive(existing?.active ?? true);
      setStep(existing ? 6 : 0);
      setDone(false);
    }
  }, [item, existing]);
  const a = parseRupeesToPaise(amount);
  const dueErr = due && !isDayKey(due) ? t('plan.badDate') : null;
  const startErr = start && !isDayKey(start) ? t('plan.badDate') : null;
  const tenureN = tenure ? parseInt(tenure, 10) : null;
  const tenureErr =
    tenure && (!tenureN || tenureN < 1 || tenureN > 600)
      ? t('plan.r.badTenure')
      : null;
  const principalPaise = principal ? parseRupeesToPaise(principal) : null;
  const valid =
    !!name.trim() &&
    !!a &&
    a > 0 &&
    !!due &&
    !dueErr &&
    !startErr &&
    !tenureErr;
  const canNext = [
    !!name.trim(),
    true,
    !!a && a > 0,
    true,
    !!due && !dueErr,
    !startErr && !tenureErr,
  ][step];
  const today = istDayKey(new Date());

  const save = async () => {
    setSaving(true);
    const body = {
      name: name.trim(),
      amount_paise: a!,
      cadence,
      next_due: due,
      active,
      type: rtype,
      principal_paise: emi ? principalPaise || null : null,
      tenure_months: emi ? tenureN : null,
      start_date: emi && start ? start : null,
    };
    const r = await mutate(
      api =>
        existing
          ? api.updateRecurring(existing.id, body)
          : api.createRecurring(body),
      { success: t('plan.r.savedT') },
    );
    setSaving(false);
    if (r) {
      setDone(true);
    }
  };

  const back = idx > 0 && !(existing && step === 6) ? () => go(-1) : undefined;
  const footer = done ? undefined : step === 6 ? (
    <StepButtons
      onBack={back}
      onNext={save}
      nextLabel={t('plan.r.save')}
      nextGlyph="check"
      nextLoading={saving}
      nextDisabled={!valid}
      nextTestID="recurring-save"
    />
  ) : step === 1 || step === 3 ? undefined : (
    <StepButtons
      onBack={back}
      onNext={() => go(1)}
      nextDisabled={!canNext}
      nextTestID="recurring-next"
    />
  );

  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={t(existing ? 'plan.r.flowEdit' : 'plan.r.flowNew')}
      footer={footer}
    >
      {done ? (
        <SuccessPanel
          title={t('plan.r.savedTitle')}
          sentence={t('plan.r.savedSentence', {
            name: name.trim(),
            amount: money(a ?? 0),
            cadence: t(`plan.r.cad.${cadence}` as StringKey),
            date: formatDayKey(due, true),
          })}
        >
          <BigActionButton
            label={t('common.done')}
            onPress={onClose}
            testID="recurring-done"
          />
        </SuccessPanel>
      ) : step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={total}
            title={t('plan.r.q.name')}
            subtitle={t('plan.r.q.nameHint')}
          />
          <TextField
            label={t('plan.r.kv.name')}
            value={name}
            onChangeText={setName}
            placeholder={t('plan.r.namePh')}
            testID="recurring-name"
          />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader step={idx + 1} total={total} title={t('plan.r.q.type')} />
          {R_TYPES.map(rt => (
            <BigActionButton
              key={rt}
              glyph={R_GLYPH[rt]}
              label={t(`plan.r.type.${rt}` as StringKey)}
              hint={t(`plan.r.type.${rt}Sub` as StringKey)}
              variant={rtype === rt ? 'primary' : 'secondary'}
              onPress={() => {
                setRtype(rt);
                setStep(2);
              }}
              testID={`recurring-type-${rt}`}
              style={styles.mbSm}
            />
          ))}
          <Button
            icon="chevronLeft"
            label={t('simple.goBack')}
            variant="ghost"
            onPress={() => setStep(0)}
          />
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={t('plan.r.q.amount')}
            subtitle={t('plan.r.q.amountHint')}
          />
          <TextField
            label={t('plan.r.kv.amount')}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            prefix="₹"
            error={amount && (!a || a <= 0) ? t('plan.badAmount') : null}
            testID="recurring-amount"
          />
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={t('plan.r.q.cadence')}
          />
          {CADENCES.map(c => (
            <BigActionButton
              key={c}
              glyph="calendar"
              label={t(`plan.r.cad.${c}` as StringKey)}
              variant={cadence === c ? 'primary' : 'secondary'}
              onPress={() => {
                setCadence(c);
                setStep(4);
              }}
              testID={`recurring-cad-${c}`}
              style={styles.mbSm}
            />
          ))}
          <Button
            icon="chevronLeft"
            label={t('simple.goBack')}
            variant="ghost"
            onPress={() => setStep(2)}
          />
        </>
      ) : step === 4 ? (
        <>
          <StepHeader step={idx + 1} total={total} title={t('plan.r.q.due')} />
          <View style={styles.chips}>
            {[
              { k: 'plan.r.today' as StringKey, v: today },
              { k: 'plan.r.tomorrow' as StringKey, v: addDaysToKey(today, 1) },
              { k: 'plan.r.in7' as StringKey, v: addDaysToKey(today, 7) },
            ].map(c => (
              <Chip
                key={c.k}
                label={t(c.k)}
                selected={due === c.v}
                onPress={() => setDue(c.v)}
              />
            ))}
          </View>
          <TextField
            label={t('plan.r.dateField')}
            value={due}
            onChangeText={setDue}
            placeholder="2027-01-05"
            error={dueErr}
            keyboardType="numbers-and-punctuation"
            testID="recurring-due"
          />
          {due && !dueErr ? (
            <Text style={[type.body]}>
              {t('plan.r.chosen', { date: formatDayKey(due, true) })}
            </Text>
          ) : null}
        </>
      ) : step === 5 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={t('plan.r.q.loan')}
            subtitle={t('plan.r.q.loanHint')}
          />
          <TextField
            label={t('plan.r.principal')}
            value={principal}
            onChangeText={setPrincipal}
            keyboardType="decimal-pad"
            prefix="₹"
          />
          <TextField
            label={t('plan.r.tenure')}
            value={tenure}
            onChangeText={setTenure}
            keyboardType="number-pad"
            error={tenureErr}
          />
          <TextField
            label={t('plan.r.start')}
            value={start}
            onChangeText={setStart}
            placeholder="2026-01-05"
            error={startErr}
            keyboardType="numbers-and-punctuation"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={total}
            total={total}
            title={t('plan.r.q.check')}
            subtitle={t('plan.tapToChange')}
          />
          <Card padded={false} style={styles.listCard}>
            <CheckLine
              label={t('plan.r.kv.name')}
              value={name.trim() || t('plan.notSet')}
              onPress={() => setStep(0)}
            />
            <CheckLine
              label={t('plan.r.kv.type')}
              value={t(`plan.r.type.${rtype}` as StringKey)}
              onPress={() => setStep(1)}
            />
            <CheckLine
              label={t('plan.r.kv.amount')}
              value={a ? money(a) : t('plan.notSet')}
              onPress={() => setStep(2)}
            />
            <CheckLine
              label={t('plan.r.kv.cadence')}
              value={t(`plan.r.cad.${cadence}` as StringKey)}
              onPress={() => setStep(3)}
            />
            <CheckLine
              label={t('plan.r.kv.due')}
              value={
                due && !dueErr ? formatDayKey(due, true) : t('plan.notSet')
              }
              onPress={() => setStep(4)}
              last={!emi}
            />
            {emi ? (
              <CheckLine
                label={t('plan.r.kv.loan')}
                value={
                  principalPaise || tenureN
                    ? t('plan.r.loanLine', {
                        amount: principalPaise ? money(principalPaise) : '—',
                        months: tenureN ?? '—',
                      })
                    : t('plan.notSet')
                }
                onPress={() => setStep(5)}
                last
              />
            ) : null}
          </Card>
          <SwitchRow
            title={t('plan.r.activeT')}
            subtitle={t('plan.r.activeSub')}
            value={active}
            onValueChange={setActive}
          />
          {existing ? (
            <Button
              icon="trash" label={t('plan.r.delete')}
              variant="danger"
              style={styles.mtSm}
              onPress={() => setConfirmDel(true)}
              testID="recurring-delete"
            />
          ) : null}
        </>
      )}
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title={t('plan.r.delTitle')}
        body={t('plan.r.delBody')}
        confirmLabel={t('plan.r.delYes')}
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteRecurring(existing!.id), {
            success: t('plan.r.deletedT'),
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Refunds (money coming back) ----------------

export function RefundsScreen() {
  const t = useT();
  const refunds = useQuery(api => api.listRefunds(), []);
  const nav = useNav();
  const mutate = useMutate();
  const money = useMoneyText();
  const { colors } = useTheme();
  const [losing, setLosing] = useState<string | null>(null);
  return (
    <Screen
      back
      title={t('plan.rf.title')}
      subtitle={t('plan.rf.sub')}
      guide={{
        key: 'refunds',
        steps: [
          { glyph: 'receipt', text: t('plan.rf.guide.1') },
          { glyph: 'clock', text: t('plan.rf.guide.2') },
          { glyph: 'checkCircle', text: t('plan.rf.guide.3') },
        ],
      }}
      refreshing={refunds.refreshing}
      onRefresh={refunds.refetch}
    >
      <QueryView query={refunds}>
        {list =>
          list.length === 0 ? (
            <PlainEmptyState
              glyph="undo"
              title={t('plan.rf.emptyTitle')}
              body={t('plan.rf.emptyBody')}
              actionLabel={t('plan.rf.goPayments')}
              actionGlyph="receipt"
              onAction={() => nav.switchTab('transactions')}
            />
          ) : (
            <>
              {list.map(r => {
                const state = t(`plan.rf.state.${r.state}` as StringKey);
                return (
                  <Card
                    key={r.id}
                    style={styles.mb}
                    accessibilityLabel={t('plan.rf.cardA11y', {
                      note: r.note || t('plan.rf.untitled'),
                      amount: money(r.expected_paise),
                      state,
                    })}
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.flex}>
                        <Text style={[type.bodyStrong, { color: colors.text }]}>
                          {r.note || t('plan.rf.untitled')}
                        </Text>
                        <View style={styles.mtXs}>
                          <Badge
                            label={state}
                            tone={
                              r.state === 'received'
                                ? 'in'
                                : r.state === 'lost'
                                ? 'out'
                                : 'warning'
                            }
                          />
                        </View>
                      </View>
                      <AmountText paise={r.expected_paise} direction="in" />
                    </View>
                    {r.state !== 'received' ? (
                      <BigActionButton
                        glyph="checkCircle"
                        label={t('plan.rf.received')}
                        onPress={() =>
                          mutate(
                            api =>
                              api.updateRefund(r.id, { state: 'received' }),
                            { success: t('plan.rf.toastReceived') },
                          )
                        }
                        testID={`refund-received-${r.id}`}
                        style={styles.mt}
                      />
                    ) : null}
                    <View style={[styles.row, styles.mtSm]}>
                      {r.state === 'expected' ? (
                        <Button
                          icon="moon" label={t('plan.rf.partial')}
                          variant="outline"
                          style={styles.flex}
                          onPress={() =>
                            mutate(
                              api =>
                                api.updateRefund(r.id, { state: 'partial' }),
                              { success: t('plan.rf.toastPartial') },
                            )
                          }
                        />
                      ) : null}
                      {r.state !== 'lost' && r.state !== 'received' ? (
                        <Button
                          icon="close" label={t('plan.rf.lost')}
                          variant="ghost"
                          style={styles.flex}
                          onPress={() => setLosing(r.id)}
                        />
                      ) : null}
                    </View>
                    <Button
                      icon="receipt" label={`${t('plan.rf.original')} ›`}
                      variant="ghost"
                      onPress={() =>
                        nav.push('TransactionDetail', {
                          id: r.original_transaction_id,
                        })
                      }
                    />
                  </Card>
                );
              })}
            </>
          )
        }
      </QueryView>
      <ConfirmSheet
        visible={!!losing}
        onClose={() => setLosing(null)}
        title={t('plan.rf.lostTitle')}
        body={t('plan.rf.lostBody')}
        confirmLabel={t('plan.rf.lostYes')}
        onConfirm={() => {
          const id = losing!;
          setLosing(null);
          mutate(api => api.updateRefund(id, { state: 'lost' }), {
            success: t('plan.rf.toastLost'),
          });
        }}
      />
    </Screen>
  );
}

// ---------------- Reports ----------------

type Period = 'day' | 'week' | 'month' | 'year';

function periodRange(
  period: Period,
  anchor: string,
): { from: string; to: string; label: string } {
  if (period === 'day') {
    return { from: anchor, to: anchor, label: formatDayKey(anchor, true) };
  }
  if (period === 'week') {
    const [y, m, d] = anchor.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const from = addDaysToKey(anchor, -((dow + 6) % 7));
    const to = addDaysToKey(from, 6);
    return {
      from,
      to,
      label: `${formatDayKey(from)} – ${formatDayKey(to, true)}`,
    };
  }
  if (period === 'month') {
    const mk = anchor.slice(0, 7);
    return {
      from: `${mk}-01`,
      to: `${mk}-${daysInMonth(mk)}`,
      label: monthLabel(mk),
    };
  }
  const y = anchor.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: y };
}

function shiftAnchor(period: Period, anchor: string, dir: number): string {
  if (period === 'day') {
    return addDaysToKey(anchor, dir);
  }
  if (period === 'week') {
    return addDaysToKey(anchor, 7 * dir);
  }
  const [y, m] = anchor.split('-').map(Number);
  if (period === 'month') {
    const t = new Date(Date.UTC(y, m - 1 + dir, 1));
    return t.toISOString().slice(0, 10);
  }
  return `${y + dir}-01-01`;
}

export function ReportsScreen() {
  const t = useT();
  const { colors } = useTheme();
  const today = istDayKey(new Date());
  const [period, setPeriod] = useState<Period>('month');
  const [anchor, setAnchor] = useState(today);
  const range = useMemo(() => periodRange(period, anchor), [period, anchor]);
  const trendGroup = period === 'year' ? 'month' : 'day';
  const byCategory = useQuery(
    api =>
      api.getReport({ from: range.from, to: range.to, group_by: 'category' }),
    [range.from, range.to],
  );
  const byMerchant = useQuery(
    api =>
      api.getReport({ from: range.from, to: range.to, group_by: 'merchant' }),
    [range.from, range.to],
  );
  const trend = useQuery(
    api =>
      api.getReport({ from: range.from, to: range.to, group_by: trendGroup }),
    [range.from, range.to, trendGroup],
  );
  const atEnd = range.to >= today;

  const trendData = useMemo(() => {
    if (!trend.data || period === 'day') {
      return [];
    }
    const map = new Map(trend.data.rows.map(r => [r.key, r.total_paise]));
    const out: { key: string; label: string; value: number }[] = [];
    if (period === 'year') {
      for (let m = 1; m <= 12; m++) {
        const k = `${range.from.slice(0, 4)}-${m < 10 ? '0' : ''}${m}`;
        out.push({
          key: k,
          label: monthLabel(k, false).slice(0, 3),
          value: map.get(k) ?? 0,
        });
      }
    } else {
      for (let k = range.from; k <= range.to; k = addDaysToKey(k, 1)) {
        out.push({
          key: k,
          label:
            period === 'week' ? weekdayShort(k) : String(Number(k.slice(8))),
          value: map.get(k) ?? 0,
        });
      }
    }
    return out;
  }, [trend.data, period, range]);

  return (
    <Screen
      back
      title={t('plan.rp.title')}
      subtitle={t('plan.rp.sub')}
      guide={{
        key: 'reports',
        steps: [
          { glyph: 'calendar', text: t('plan.rp.guide.1') },
          { glyph: 'swap', text: t('plan.rp.guide.2') },
          { glyph: 'plan', text: t('plan.rp.guide.3') },
        ],
      }}
      refreshing={byCategory.refreshing}
      onRefresh={() => {
        byCategory.refetch();
        byMerchant.refetch();
        trend.refetch();
      }}
    >
      <SegmentedControl
        options={[
          { value: 'day', label: t('plan.rp.day') },
          { value: 'week', label: t('plan.rp.week') },
          { value: 'month', label: t('plan.rp.month') },
          { value: 'year', label: t('plan.rp.year') },
        ]}
        value={period}
        onChange={v => {
          setPeriod(v);
          setAnchor(today);
        }}
        accessibilityLabel={t('plan.rp.periodA11y')}
      />
      <View style={styles.periodNav}>
        <Pressable
          onPress={() => setAnchor(a => shiftAnchor(period, a, -1))}
          accessibilityRole="button"
          accessibilityLabel={t('plan.rp.earlierA11y')}
          style={styles.navBtn}
          testID="report-earlier"
        >
          <Text style={[type.button, { color: colors.gold }]}>
            {t('plan.rp.earlier')}
          </Text>
        </Pressable>
        <Text style={[type.heading, styles.flexCenter, { color: colors.text }]}>
          {range.label}
        </Text>
        <Pressable
          onPress={() => !atEnd && setAnchor(a => shiftAnchor(period, a, 1))}
          accessibilityRole="button"
          accessibilityLabel={t('plan.rp.laterA11y')}
          accessibilityState={{ disabled: atEnd }}
          style={[styles.navBtn, atEnd && styles.disabled]}
          testID="report-later"
        >
          <Text style={[type.button, { color: colors.gold }]}>
            {t('plan.rp.later')}
          </Text>
        </Pressable>
      </View>

      <QueryView query={byCategory} skeleton={<LoadingSkeleton rows={4} />}>
        {rep => (
          <>
            <Card variant="gold">
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[type.body, { color: colors.textMuted }]}>
                    {t('plan.rp.spent')}
                  </Text>
                  <AmountText
                    paise={rep.expense_paise}
                    direction="out"
                    size="large"
                    decimals="never"
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={[type.body, { color: colors.textMuted }]}>
                    {t('plan.rp.income')}
                  </Text>
                  <AmountText
                    paise={rep.income_paise}
                    direction="in"
                    size="large"
                    decimals="never"
                  />
                </View>
              </View>
              <Text
                style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
              >
                {t('plan.rp.caption')}
              </Text>
            </Card>
            {trendData.length ? (
              <>
                <SectionHeader
                  title={t(
                    period === 'year'
                      ? 'plan.rp.trendMonth'
                      : 'plan.rp.trendDay',
                  )}
                />
                <Card>
                  <BarChart
                    data={trendData}
                    highlightKey={period === 'year' ? today.slice(0, 7) : today}
                    labelEvery={period === 'month' ? 5 : 1}
                  />
                </Card>
              </>
            ) : null}
            <SectionHeader title={t('plan.rp.byCat')} />
            <Card>
              {rep.rows.length ? (
                <BreakdownList
                  rows={rep.rows.map(r => ({
                    key: r.key,
                    label: r.label,
                    value: r.total_paise,
                    sub:
                      r.count === 1
                        ? t('plan.rp.count1')
                        : t('plan.rp.countN', { n: r.count }),
                  }))}
                  limit={12}
                />
              ) : (
                <PlainEmptyState glyph="inbox" title={t('plan.rp.noneSpent')} />
              )}
            </Card>
          </>
        )}
      </QueryView>
      <SectionHeader title={t('plan.rp.byShop')} />
      <Card>
        {byMerchant.loading ? (
          <LoadingSkeleton hero={false} rows={3} />
        ) : byMerchant.error && !byMerchant.data ? (
          <ErrorState
            error={byMerchant.error}
            onRetry={byMerchant.reload}
            compact
          />
        ) : byMerchant.data?.rows.length ? (
          <BreakdownList
            rows={byMerchant.data.rows.map(r => ({
              key: r.key,
              label: r.label,
              value: r.total_paise,
              sub:
                r.count === 1
                  ? t('plan.rp.count1')
                  : t('plan.rp.countN', { n: r.count }),
            }))}
            limit={10}
          />
        ) : (
          <PlainEmptyState glyph="inbox" title={t('plan.rp.nothing')} />
        )}
      </Card>
      {trend.error && !trend.data ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {errorMessage(trend.error)}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexCenter: { flex: 1, textAlign: 'center' },
  mbSm: { marginBottom: spacing.sm },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtL: { marginTop: spacing.xl },
  mtSm: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  gap: { width: spacing.sm },
  bullet: { flexDirection: 'row', marginBottom: spacing.sm },
  listCard: { paddingHorizontal: spacing.lg },
  right: { alignItems: 'flex-end' },
  periodNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.lg,
  },
  navBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.3 },
});
