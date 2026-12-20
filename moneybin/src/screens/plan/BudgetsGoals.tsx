import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type {
  Budget,
  BudgetPeriod,
  Category,
  Goal,
  GoalType,
} from '../../api/types';
import {
  AmountText,
  BigActionButton,
  Button,
  Card,
  Chip,
  ListRow,
  PlainEmptyState,
  ProgressBar,
  ProgressRing,
  QueryView,
  Screen,
  Sheet,
  StepButtons,
  StepHeader,
  SuccessPanel,
  SwitchRow,
  TextField,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  formatDayKey,
  isDayKey,
  istDayKey,
} from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { useMoneyText } from '../insights/widgets';
import { CategoryPickerSheet, ConfirmSheet } from '../shared/Pickers';

/** A "check" line: the answer in big text, the question underneath, tap to go back to it. */
export function CheckLine({
  label,
  value,
  onPress,
  last,
}: {
  label: string;
  value: string;
  onPress: () => void;
  last?: boolean;
}) {
  const t = useT();
  return (
    <ListRow
      title={value}
      subtitle={label}
      chevron
      divider={!last}
      onPress={onPress}
      accessibilityLabel={t('plan.rowA11y', { label, value })}
    />
  );
}

// ---------------- Budgets (spending limits) ----------------

export function BudgetsScreen() {
  const t = useT();
  const budgets = useQuery(api => api.listBudgets(), []);
  const { colors } = useTheme();
  const money = useMoneyText();
  const [editing, setEditing] = useState<Budget | 'new' | null>(null);
  return (
    <Screen
      back
      title={t('plan.b.title')}
      subtitle={t('plan.b.sub')}
      guide={{
        key: 'budgets',
        steps: [
          { glyph: 'goal', text: t('plan.b.guide.1') },
          { glyph: 'alert', text: t('plan.b.guide.2') },
          { glyph: 'edit', text: t('plan.b.guide.3') },
        ],
      }}
      refreshing={budgets.refreshing}
      onRefresh={budgets.refetch}
    >
      <QueryView query={budgets}>
        {list =>
          list.length === 0 ? (
            <PlainEmptyState
              glyph="goal"
              title={t('plan.noBudgets')}
              body={t('plan.b.emptyBody')}
              actionLabel={t('plan.b.new')}
              actionGlyph="plus"
              onAction={() => setEditing('new')}
              testID="budget-empty"
            />
          ) : (
            <>
              <BigActionButton
                glyph="plus"
                label={t('plan.b.new')}
                hint={t('plan.b.newHint')}
                onPress={() => setEditing('new')}
                testID="budget-new"
                style={styles.mb}
              />
              {list.map(b => {
                const ratio = b.limit_paise ? b.spent_paise / b.limit_paise : 0;
                const pct = Math.round(ratio * 100);
                const alert = pct >= b.alert_percent;
                const state =
                  ratio > 1
                    ? t('plan.b.over', {
                        amount: money(b.spent_paise - b.limit_paise),
                      })
                    : alert
                    ? t('plan.b.leftWarn', {
                        amount: money(b.limit_paise - b.spent_paise),
                      })
                    : t('plan.b.left', {
                        amount: money(b.limit_paise - b.spent_paise),
                      });
                return (
                  <Card
                    key={b.id}
                    style={styles.mb}
                    onPress={() => setEditing(b)}
                    accessibilityLabel={t('plan.b.cardA11y', {
                      name: b.name,
                      spent: money(b.spent_paise),
                      limit: money(b.limit_paise),
                      state,
                    })}
                  >
                    <Text style={[type.heading, { color: colors.text }]}>
                      {b.name}
                    </Text>
                    <Text style={[type.body, { color: colors.textMuted }]}>
                      {t(
                        b.period === 'monthly'
                          ? 'plan.b.thisMonth'
                          : 'plan.b.thisWeek',
                      )}
                      {' · '}
                      {b.category_name ?? t('plan.b.all')}
                    </Text>
                    <Text style={[type.caption, { color: colors.textMuted }]}>
                      {t('plan.b.warnAt', { pct: b.alert_percent })}
                      {b.rollover ? ` · ${t('plan.b.rolls')}` : ''}
                    </Text>
                    {b.carried_over_paise ? (
                      <Text style={[type.caption, { color: colors.goldLight }]}>
                        {t('plan.b.carried', {
                          amount: money(b.carried_over_paise),
                          limit: money(
                            b.effective_limit_paise ?? b.limit_paise,
                          ),
                        })}
                      </Text>
                    ) : null}
                    <View style={[styles.rowBetween, styles.mt]}>
                      <AmountText
                        paise={b.spent_paise}
                        size="large"
                        arrow={false}
                        color={ratio > 1 ? colors.moneyOut : colors.text}
                      />
                      <Text style={[type.body, { color: colors.textMuted }]}>
                        {t('plan.b.spentOf', { limit: money(b.limit_paise) })}
                      </Text>
                    </View>
                    <View style={styles.mtSm}>
                      <ProgressBar
                        progress={ratio}
                        marker={b.alert_percent / 100}
                        color={alert ? colors.warning : colors.gold}
                        height={10}
                      />
                    </View>
                    <Text
                      style={[
                        type.body,
                        styles.mtSm,
                        {
                          color:
                            ratio > 1
                              ? colors.moneyOut
                              : alert
                              ? colors.warning
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {ratio > 1 || alert ? '⚠ ' : ''}
                      {state}
                    </Text>
                    <Text
                      style={[
                        type.caption,
                        styles.mtSm,
                        { color: colors.gold },
                      ]}
                    >
                      {t('plan.change')} ›
                    </Text>
                  </Card>
                );
              })}
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('plan.b.note')}
              </Text>
            </>
          )
        }
      </QueryView>
      <BudgetSheet budget={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const WARN_CHOICES = [50, 80, 90, 100];
const B_TOTAL = 6;

/**
 * New / change spending limit, one question per step:
 * what for → name → how much → month or week → when to warn → check → saved.
 * Changing an existing limit opens straight on the check step.
 */
export function BudgetSheet({
  budget,
  onClose,
}: {
  budget: Budget | 'new' | null;
  onClose: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const mutate = useMutate();
  const existing = budget && budget !== 'new' ? budget : null;
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [category, setCategory] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [oneType, setOneType] = useState(false);
  const [limit, setLimit] = useState('');
  const [alert, setAlert] = useState('80');
  const [rollover, setRollover] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (budget) {
      setName(existing?.name ?? '');
      setPeriod(existing?.period ?? 'monthly');
      setCategory(
        existing?.category_id
          ? { id: existing.category_id, name: existing.category_name ?? '' }
          : null,
      );
      setOneType(!!existing?.category_id);
      setLimit(existing ? paiseToInput(existing.limit_paise) : '');
      setAlert(String(existing?.alert_percent ?? 80));
      setRollover(!!existing?.rollover);
      setStep(existing ? B_TOTAL - 1 : 0);
      setDone(false);
    }
  }, [budget, existing]);
  const limitPaise = parseRupeesToPaise(limit);
  const alertN = parseInt(alert, 10);
  const errLimit =
    limit && (!limitPaise || limitPaise <= 0) ? t('plan.badAmount') : null;
  const errAlert =
    alert && (isNaN(alertN) || alertN < 1 || alertN > 100)
      ? t('plan.b.badPct')
      : null;
  const valid = !!name.trim() && !!limitPaise && limitPaise > 0 && !errAlert;

  const save = async () => {
    setSaving(true);
    const body = {
      name: name.trim(),
      period,
      category_id: oneType ? category?.id ?? null : null,
      limit_paise: limitPaise!,
      alert_percent: alertN || 80,
      rollover,
    };
    const r = await mutate(
      api =>
        existing ? api.updateBudget(existing.id, body) : api.createBudget(body),
      { success: t('plan.b.toastSaved') },
    );
    setSaving(false);
    if (r) {
      setDone(true);
    }
  };

  const canNext = [
    !oneType || !!category,
    !!name.trim(),
    !!limitPaise && limitPaise > 0,
    true,
    !errAlert,
  ][step];
  const back =
    step > 0 && !(existing && step === B_TOTAL - 1)
      ? () => setStep(step - 1)
      : undefined;

  const footer = done ? undefined : step < B_TOTAL - 1 ? (
    <StepButtons
      onBack={back}
      onNext={() => setStep(step + 1)}
      nextDisabled={!canNext}
      nextTestID="budget-next"
    />
  ) : (
    <StepButtons
      onBack={back}
      onNext={save}
      nextLabel={t('plan.b.save')}
      nextGlyph="check"
      nextLoading={saving}
      nextDisabled={!valid}
      nextTestID="budget-save"
    />
  );

  return (
    <Sheet
      visible={!!budget}
      onClose={onClose}
      title={t(existing ? 'plan.b.flowEdit' : 'plan.b.flowNew')}
      footer={footer}
    >
      {done ? (
        <SuccessPanel
          title={t('plan.b.savedTitle')}
          sentence={t(
            period === 'monthly' ? 'plan.b.savedMonth' : 'plan.b.savedWeek',
            {
              name: name.trim(),
              amount: money(limitPaise ?? 0),
              pct: alertN || 80,
            },
          )}
        >
          <BigActionButton
            label={t('common.done')}
            onPress={onClose}
            testID="budget-done"
          />
        </SuccessPanel>
      ) : step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={B_TOTAL}
            title={t('plan.b.q.cat')}
            subtitle={t('plan.b.q.catHint')}
          />
          <BigActionButton
            glyph="receipt"
            label={t('plan.b.all')}
            hint={t('plan.b.allSub')}
            variant={oneType ? 'secondary' : 'primary'}
            onPress={() => {
              setOneType(false);
              setCategory(null);
              setStep(1);
            }}
            testID="budget-all"
          />
          <BigActionButton
            glyph="tag"
            label={
              oneType && category
                ? t('plan.b.catChosen', { name: category.name })
                : t('plan.b.one')
            }
            hint={t('plan.b.oneSub')}
            variant={oneType ? 'primary' : 'secondary'}
            onPress={() => {
              setOneType(true);
              setPicking(true);
            }}
            testID="budget-one"
            style={styles.mt}
          />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={B_TOTAL}
            title={t('plan.b.q.name')}
            subtitle={t('plan.b.q.nameHint')}
          />
          <TextField
            label={t('plan.b.kv.name')}
            value={name}
            onChangeText={setName}
            placeholder={t('plan.b.namePh')}
            testID="budget-name"
          />
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={3}
            total={B_TOTAL}
            title={t('plan.b.q.amount')}
            subtitle={t('plan.b.q.amountHint')}
          />
          <TextField
            label={t('plan.b.kv.amount')}
            value={limit}
            onChangeText={setLimit}
            keyboardType="decimal-pad"
            prefix="₹"
            error={errLimit}
            testID="budget-limit"
          />
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={4}
            total={B_TOTAL}
            title={t('plan.b.q.period')}
            subtitle={t('plan.b.q.periodHint')}
          />
          <BigActionButton
            glyph="calendar"
            label={t('plan.b.monthly')}
            variant={period === 'monthly' ? 'primary' : 'secondary'}
            onPress={() => {
              setPeriod('monthly');
              setStep(4);
            }}
            testID="budget-monthly"
          />
          <BigActionButton
            glyph="calendar"
            label={t('plan.b.weekly')}
            variant={period === 'weekly' ? 'primary' : 'secondary'}
            onPress={() => {
              setPeriod('weekly');
              setStep(4);
            }}
            testID="budget-weekly"
            style={styles.mt}
          />
        </>
      ) : step === 4 ? (
        <>
          <StepHeader
            step={5}
            total={B_TOTAL}
            title={t('plan.b.q.warn')}
            subtitle={t('plan.b.q.warnHint')}
          />
          <View style={styles.chips}>
            {WARN_CHOICES.map(w => (
              <Chip
                key={w}
                label={t('plan.b.warnPct', { pct: w })}
                selected={alertN === w}
                onPress={() => setAlert(String(w))}
              />
            ))}
          </View>
          <TextField
            label={t('plan.b.warnOwn')}
            value={alert}
            onChangeText={setAlert}
            keyboardType="number-pad"
            error={errAlert}
            testID="budget-alert"
          />
          <SwitchRow
            title={t('plan.b.rollTitle')}
            subtitle={t('plan.b.rollSub')}
            value={rollover}
            onValueChange={setRollover}
          />
        </>
      ) : (
        <>
          <StepHeader
            step={B_TOTAL}
            total={B_TOTAL}
            title={t('plan.b.q.check')}
            subtitle={t('plan.tapToChange')}
          />
          <Card padded={false} style={styles.list}>
            <CheckLine
              label={t('plan.b.kv.for')}
              value={oneType && category ? category.name : t('plan.b.all')}
              onPress={() => setStep(0)}
            />
            <CheckLine
              label={t('plan.b.kv.name')}
              value={name.trim() || t('plan.notSet')}
              onPress={() => setStep(1)}
            />
            <CheckLine
              label={t('plan.b.kv.amount')}
              value={limitPaise ? money(limitPaise) : t('plan.notSet')}
              onPress={() => setStep(2)}
            />
            <CheckLine
              label={t('plan.b.kv.period')}
              value={t(
                period === 'monthly' ? 'plan.b.monthly' : 'plan.b.weekly',
              )}
              onPress={() => setStep(3)}
            />
            <CheckLine
              label={t('plan.b.kv.warn')}
              value={t('plan.b.warnPct', { pct: alertN || 80 })}
              onPress={() => setStep(4)}
            />
            <CheckLine
              label={t('plan.b.kv.roll')}
              value={t(rollover ? 'common.on' : 'common.off')}
              onPress={() => setStep(4)}
              last
            />
          </Card>
          {existing ? (
            <Button
              icon="trash" label={t('plan.b.delete')}
              variant="danger"
              style={styles.mt}
              onPress={() => setConfirmDel(true)}
              testID="budget-delete"
            />
          ) : null}
          <Text
            style={[type.caption, styles.mtSm, { color: colors.textMuted }]}
          >
            {t('plan.b.note')}
          </Text>
        </>
      )}
      <CategoryPickerSheet
        visible={picking}
        allowNone
        onClose={() => setPicking(false)}
        onPick={(c: Category | null) => {
          setCategory(c ? { id: c.id, name: c.name } : null);
          setOneType(!!c);
          if (c && !name) {
            setName(c.name);
          }
          setPicking(false);
          setStep(1);
        }}
      />
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title={t('plan.b.delTitle')}
        body={t('plan.b.delBody')}
        confirmLabel={t('plan.b.delYes')}
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteBudget(existing!.id), {
            success: t('plan.b.toastDeleted'),
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Goals (savings goals) ----------------

export function GoalsScreen() {
  const t = useT();
  const goals = useQuery(api => api.listGoals(), []);
  const { colors } = useTheme();
  const money = useMoneyText();
  const [creating, setCreating] = useState(false);
  const [contributing, setContributing] = useState<Goal | null>(null);
  const mutate = useMutate();
  const [deleting, setDeleting] = useState<Goal | null>(null);
  return (
    <Screen
      back
      title={t('plan.goals')}
      subtitle={t('plan.g.sub')}
      guide={{
        key: 'goals',
        steps: [
          { glyph: 'wallet', text: t('plan.g.guide.1') },
          { glyph: 'wallet', text: t('plan.g.guide.2') },
          { glyph: 'goal', text: t('plan.g.guide.3') },
        ],
      }}
      refreshing={goals.refreshing}
      onRefresh={goals.refetch}
    >
      <QueryView query={goals}>
        {list =>
          list.length === 0 ? (
            <PlainEmptyState
              glyph="wallet"
              title={t('plan.noGoals')}
              body={t('plan.g.emptyBody')}
              actionLabel={t('plan.g.new')}
              actionGlyph="plus"
              onAction={() => setCreating(true)}
              testID="goal-empty"
            />
          ) : (
            <>
              <BigActionButton
                glyph="plus"
                label={t('plan.g.new')}
                hint={t('plan.g.newHint')}
                onPress={() => setCreating(true)}
                testID="goal-new"
                style={styles.mb}
              />
              {list.map(g => {
                const p = g.target_paise ? g.saved_paise / g.target_paise : 0;
                return (
                  <Card key={g.id} style={styles.mb}>
                    <View style={styles.goalRow}>
                      <ProgressRing
                        size={96}
                        thickness={7}
                        progress={p}
                        color={p >= 1 ? colors.moneyIn : colors.gold}
                        accessibilityLabel={t('plan.g.ringA11y', {
                          name: g.name,
                          pct: Math.round(p * 100),
                        })}
                      >
                        <Text style={[type.heading, { color: colors.text }]}>
                          {Math.round(p * 100)}%
                        </Text>
                      </ProgressRing>
                      <View style={styles.goalText}>
                        <Text style={[type.heading, { color: colors.text }]}>
                          {g.name}
                        </Text>
                        <Text style={[type.body, { color: colors.text }]}>
                          {t('plan.g.saved', {
                            saved: money(g.saved_paise),
                            target: money(g.target_paise),
                          })}
                        </Text>
                        {g.target_date ? (
                          <Text
                            style={[type.caption, { color: colors.textMuted }]}
                          >
                            {t('plan.g.by', {
                              date: formatDayKey(g.target_date, true),
                            })}
                          </Text>
                        ) : null}
                        {g.goal_type === 'sinking_fund' ? (
                          <Text
                            style={[type.caption, { color: colors.goldLight }]}
                          >
                            {g.monthly_contribution_paise
                              ? t('plan.g.fixedPlan', {
                                  amount: money(g.monthly_contribution_paise),
                                })
                              : t('plan.g.fixed')}
                          </Text>
                        ) : g.goal_type === 'emergency' ? (
                          <Text
                            style={[type.caption, { color: colors.goldLight }]}
                          >
                            {t('plan.g.emergency')}
                          </Text>
                        ) : null}
                        {g.saved_paise < g.target_paise ? (
                          <Text
                            style={[type.caption, { color: colors.textMuted }]}
                          >
                            {t('plan.g.toGo', {
                              amount: money(g.target_paise - g.saved_paise),
                            })}
                          </Text>
                        ) : (
                          <Text style={[type.body, { color: colors.moneyIn }]}>
                            {t('plan.g.reached')}
                          </Text>
                        )}
                      </View>
                    </View>
                    <BigActionButton
                      glyph="wallet"
                      label={t('plan.g.add')}
                      onPress={() => setContributing(g)}
                      accessibilityHint={t('plan.g.addA11y', { name: g.name })}
                      testID={`goal-add-${g.id}`}
                      style={styles.mt}
                    />
                    <Button
                      icon="trash" label={t('plan.g.del')}
                      variant="ghost"
                      onPress={() => setDeleting(g)}
                      accessibilityHint={t('plan.g.delA11y', { name: g.name })}
                      style={styles.mtSm}
                      testID={`goal-delete-${g.id}`}
                    />
                  </Card>
                );
              })}
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('plan.g.note')}
              </Text>
            </>
          )
        }
      </QueryView>
      <GoalCreateSheet visible={creating} onClose={() => setCreating(false)} />
      <ContributeSheet
        goal={contributing}
        onClose={() => setContributing(null)}
      />
      <ConfirmSheet
        visible={!!deleting}
        danger
        onClose={() => setDeleting(null)}
        title={t('plan.g.delTitle', { name: deleting?.name ?? '' })}
        body={t('plan.g.delBody')}
        confirmLabel={t('plan.g.delYes')}
        onConfirm={async () => {
          const g = deleting!;
          setDeleting(null);
          await mutate(api => api.deleteGoal(g.id), {
            success: t('plan.g.toastDeleted'),
          });
        }}
      />
    </Screen>
  );
}

function addMonthsKey(months: number): string {
  // ~30.4 days a month is close enough for a target date suggestion.
  return addDaysToKey(istDayKey(new Date()), Math.round(months * 30.4));
}

/**
 * New savings goal, one question per step:
 * kind → name → amount → by when → (monthly amount, for yearly costs) → check → done.
 */
export function GoalCreateSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const tr = useT();
  const money = useMoneyText();
  const mutate = useMutate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('savings');
  const [monthly, setMonthly] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (visible) {
      setStep(0);
      setName('');
      setTarget('');
      setDate('');
      setMonthly('');
      setGoalType('savings');
      setDone(false);
    }
  }, [visible]);
  const t = parseRupeesToPaise(target);
  const m = parseRupeesToPaise(monthly);
  const dateErr = date && !isDayKey(date) ? tr('plan.badDate') : null;
  const monthsLeft =
    date && !dateErr
      ? Math.max(
          1,
          (Number(date.slice(0, 4)) - new Date().getFullYear()) * 12 +
            Number(date.slice(5, 7)) -
            (new Date().getMonth() + 1),
        )
      : null;
  const suggested = t && monthsLeft ? Math.ceil(t / monthsLeft) : null;
  const fixed = goalType === 'sinking_fund';
  // steps: 0 kind, 1 name, 2 amount, 3 date, 4 monthly (fixed only), last = check
  const steps = fixed ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 5];
  const total = steps.length;
  const idx = steps.indexOf(step);
  const go = (d: number) =>
    setStep(steps[Math.min(total - 1, Math.max(0, idx + d))]);
  const valid = !!name.trim() && !!t && t > 0 && !dateErr;
  const canNext =
    step === 1
      ? !!name.trim()
      : step === 2
      ? !!t && t > 0
      : step === 3
      ? !dateErr
      : true;

  const create = async () => {
    setSaving(true);
    const r = await mutate(
      api =>
        api.createGoal({
          name: name.trim(),
          target_paise: t!,
          target_date: date || null,
          goal_type: goalType,
          monthly_contribution_paise: fixed ? m ?? suggested ?? null : null,
        }),
      { success: tr('plan.g.toast') },
    );
    setSaving(false);
    if (r) {
      setDone(true);
    }
  };

  const footer = done ? undefined : step === 5 ? (
    <StepButtons
      onBack={() => go(-1)}
      onNext={create}
      nextLabel={tr('plan.g.create')}
      nextGlyph="check"
      nextLoading={saving}
      nextDisabled={!valid}
      nextTestID="goal-save"
    />
  ) : step === 0 ? undefined : (
    <StepButtons
      onBack={() => go(-1)}
      onNext={() => go(1)}
      nextDisabled={!canNext}
      nextTestID="goal-next"
    />
  );
  const dateChoices: { label: string; value: string }[] = [
    { label: tr('plan.g.date.none'), value: '' },
    { label: tr('plan.g.date.m3'), value: addMonthsKey(3) },
    { label: tr('plan.g.date.m6'), value: addMonthsKey(6) },
    { label: tr('plan.g.date.y1'), value: addMonthsKey(12) },
  ];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={tr('plan.g.flowTitle')}
      footer={footer}
    >
      {done ? (
        <SuccessPanel
          title={tr('plan.g.savedTitle')}
          sentence={tr('plan.g.savedSentence', {
            amount: money(t ?? 0),
            name: name.trim(),
          })}
        >
          <BigActionButton
            label={tr('common.done')}
            onPress={onClose}
            testID="goal-done"
          />
        </SuccessPanel>
      ) : step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={total}
            title={tr('plan.g.q.type')}
            subtitle={tr('plan.g.q.typeHint')}
          />
          <BigActionButton
            glyph="wallet"
            label={tr('plan.g.type.savings')}
            hint={tr('plan.g.type.savingsSub')}
            onPress={() => {
              setGoalType('savings');
              setStep(1);
            }}
            testID="goal-type-savings"
          />
          <BigActionButton
            glyph="calendar"
            variant="secondary"
            label={tr('plan.g.type.fixed')}
            hint={tr('plan.g.type.fixedSub')}
            onPress={() => {
              setGoalType('sinking_fund');
              setStep(1);
            }}
            testID="goal-type-fixed"
            style={styles.mt}
          />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={tr('plan.g.q.name')}
            subtitle={tr('plan.g.q.nameHint')}
          />
          <TextField
            label={tr('plan.g.kv.name')}
            value={name}
            onChangeText={setName}
            placeholder={tr('plan.g.namePh')}
            testID="goal-name"
          />
        </>
      ) : step === 2 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={tr('plan.g.q.target')}
            subtitle={tr('plan.g.q.targetHint')}
          />
          <TextField
            label={tr('plan.g.kv.target')}
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
            prefix="₹"
            error={target && (!t || t <= 0) ? tr('plan.badAmount') : null}
            testID="goal-target"
          />
        </>
      ) : step === 3 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={tr('plan.g.q.date')}
            subtitle={tr('plan.g.q.dateHint')}
          />
          <View style={styles.chips}>
            {dateChoices.map(c => (
              <Chip
                key={c.label}
                label={c.label}
                selected={date === c.value}
                onPress={() => setDate(c.value)}
              />
            ))}
          </View>
          <TextField
            label={tr('plan.g.date.field')}
            value={date}
            onChangeText={setDate}
            placeholder="2027-03-31"
            error={dateErr}
            keyboardType="numbers-and-punctuation"
            testID="goal-date"
          />
        </>
      ) : step === 4 ? (
        <>
          <StepHeader
            step={idx + 1}
            total={total}
            title={tr('plan.g.q.monthly')}
            subtitle={
              suggested
                ? tr('plan.g.suggest', { amount: money(suggested) })
                : tr('plan.g.suggestNone')
            }
          />
          {suggested ? (
            <Button
              label={tr('plan.g.useSuggest', { amount: money(suggested) })}
              variant="outline"
              onPress={() => setMonthly(paiseToInput(suggested))}
              style={styles.mb}
            />
          ) : null}
          <TextField
            label={tr('plan.g.kv.monthly')}
            value={monthly}
            onChangeText={setMonthly}
            keyboardType="decimal-pad"
            prefix="₹"
            testID="goal-monthly"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={total}
            total={total}
            title={tr('plan.g.q.check')}
            subtitle={tr('plan.tapToChange')}
          />
          <Card padded={false} style={styles.list}>
            <CheckLine
              label={tr('plan.g.kv.type')}
              value={tr(fixed ? 'plan.g.type.fixed' : 'plan.g.type.savings')}
              onPress={() => setStep(0)}
            />
            <CheckLine
              label={tr('plan.g.kv.name')}
              value={name.trim() || tr('plan.notSet')}
              onPress={() => setStep(1)}
            />
            <CheckLine
              label={tr('plan.g.kv.target')}
              value={t ? money(t) : tr('plan.notSet')}
              onPress={() => setStep(2)}
            />
            <CheckLine
              label={tr('plan.g.kv.date')}
              value={date ? formatDayKey(date, true) : tr('plan.g.date.none')}
              onPress={() => setStep(3)}
              last={!fixed}
            />
            {fixed ? (
              <CheckLine
                label={tr('plan.g.kv.monthly')}
                value={
                  m
                    ? money(m)
                    : suggested
                    ? money(suggested)
                    : tr('plan.notSet')
                }
                onPress={() => setStep(4)}
                last
              />
            ) : null}
          </Card>
        </>
      )}
    </Sheet>
  );
}

export function ContributeSheet({
  goal,
  onClose,
}: {
  goal: Goal | null;
  onClose: () => void;
}) {
  const t = useT();
  const money = useMoneyText();
  const mutate = useMutate();
  const [amount, setAmount] = useState('');
  const p = parseRupeesToPaise(amount);
  return (
    <Sheet
      visible={!!goal}
      onClose={onClose}
      title={t('plan.g.addTitle', { name: goal?.name ?? '' })}
    >
      <TextField
        label={t('plan.g.addQ')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix="₹"
        autoFocus
        testID="goal-add-amount"
      />
      <View style={styles.chips}>
        {[50000, 100000, 500000].map(v => (
          <Chip
            key={v}
            label={money(v)}
            selected={p === v}
            onPress={() => setAmount(paiseToInput(v))}
          />
        ))}
      </View>
      <BigActionButton
        glyph="wallet"
        label={t('plan.g.addBtn')}
        disabled={!p || p <= 0}
        testID="goal-add-save"
        onPress={async () => {
          const r = await mutate(api => api.contributeGoal(goal!.id, p!), {
            success: t('plan.g.added', { amount: money(p!) }),
          });
          if (r) {
            setAmount('');
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  goalRow: { flexDirection: 'row', alignItems: 'center' },
  goalText: { flex: 1, marginLeft: spacing.xl },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  list: { paddingHorizontal: spacing.lg },
});
