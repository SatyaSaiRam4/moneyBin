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
  Button,
  Card,
  EmptyState,
  ProgressBar,
  ProgressRing,
  QueryView,
  Screen,
  SegmentedControl,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDayKey, isDayKey } from '../../utils/date';
import {
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { useMoneyText } from '../insights/widgets';
import { CategoryPickerSheet, ConfirmSheet } from '../shared/Pickers';

// ---------------- Budgets ----------------

export function BudgetsScreen() {
  const budgets = useQuery(api => api.listBudgets(), []);
  const { colors } = useTheme();
  const money = useMoneyText();
  const [editing, setEditing] = useState<Budget | 'new' | null>(null);
  return (
    <Screen
      back
      title="Budgets"
      eyebrow="Spending limits"
      refreshing={budgets.refreshing}
      onRefresh={budgets.refetch}
      right={
        <Button
          label="New"
          size="sm"
          variant="outline"
          icon="plus"
          onPress={() => setEditing('new')}
        />
      }
    >
      <QueryView query={budgets}>
        {list =>
          list.length === 0 ? (
            <EmptyState
              icon="plan"
              title="No budgets yet"
              body="Set a monthly limit overall or per category. We'll warn you at your alert level."
              actionLabel="Create budget"
              onAction={() => setEditing('new')}
            />
          ) : (
            <>
              {list.map(b => {
                const ratio = b.spent_paise / b.limit_paise;
                const alert = ratio * 100 >= b.alert_percent;
                return (
                  <Card
                    key={b.id}
                    style={styles.mb}
                    onPress={() => setEditing(b)}
                    accessibilityLabel={`${b.name} budget. ${formatPaise(
                      b.spent_paise,
                    )} of ${formatPaise(b.limit_paise)} spent. Edit`}
                  >
                    <View style={styles.rowBetween}>
                      <View>
                        <Text style={[type.heading, { color: colors.text }]}>
                          {b.name}
                        </Text>
                        <Text
                          style={[type.caption, { color: colors.textMuted }]}
                        >
                          {b.period === 'monthly' ? 'This month' : 'This week'}{' '}
                          · {b.category_name ?? 'All spending'} · alert at{' '}
                          {b.alert_percent}%{b.rollover ? ' · rolls over' : ''}
                        </Text>
                        {b.carried_over_paise ? (
                          <Text
                            style={[type.caption, { color: colors.goldLight }]}
                          >
                            +{money(b.carried_over_paise)} unused from last{' '}
                            {b.period === 'monthly' ? 'month' : 'week'} · limit{' '}
                            {money(b.effective_limit_paise ?? b.limit_paise)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <View style={[styles.rowBetween, styles.mt]}>
                      <AmountText
                        paise={b.spent_paise}
                        size="large"
                        arrow={false}
                        color={ratio > 1 ? colors.moneyOut : colors.text}
                      />
                      <Text style={[type.small, { color: colors.textMuted }]}>
                        of {formatPaise(b.limit_paise, { decimals: 'never' })}
                      </Text>
                    </View>
                    <View style={styles.mtSm}>
                      <ProgressBar
                        progress={ratio}
                        marker={b.alert_percent / 100}
                        color={alert ? colors.warning : colors.gold}
                        height={8}
                        accessibilityLabel={`${Math.round(
                          ratio * 100,
                        )} percent used`}
                      />
                    </View>
                    <Text
                      style={[
                        type.caption,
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
                      {ratio > 1
                        ? `Over by ${formatPaise(
                            b.spent_paise - b.limit_paise,
                          )}`
                        : `${formatPaise(b.limit_paise - b.spent_paise)} left${
                            alert ? ' — past your alert level' : ''
                          }`}
                    </Text>
                  </Card>
                );
              })}
              <Text style={[type.caption, { color: colors.textFaint }]}>
                Budgets count confirmed spending only. Loans, repayments and
                self-transfers are excluded.
              </Text>
            </>
          )
        }
      </QueryView>
      <BudgetSheet budget={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function BudgetSheet({
  budget,
  onClose,
}: {
  budget: Budget | 'new' | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const existing = budget && budget !== 'new' ? budget : null;
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [category, setCategory] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [limit, setLimit] = useState('');
  const [alert, setAlert] = useState('80');
  const [rollover, setRollover] = useState(false);
  const [picking, setPicking] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  useEffect(() => {
    if (budget) {
      setName(existing?.name ?? '');
      setPeriod(existing?.period ?? 'monthly');
      setCategory(
        existing?.category_id
          ? { id: existing.category_id, name: existing.category_name ?? '' }
          : null,
      );
      setLimit(existing ? paiseToInput(existing.limit_paise) : '');
      setAlert(String(existing?.alert_percent ?? 80));
      setRollover(!!existing?.rollover);
    }
  }, [budget, existing]);
  const limitPaise = parseRupeesToPaise(limit);
  const alertN = parseInt(alert, 10);
  const errLimit =
    limit && (!limitPaise || limitPaise <= 0)
      ? 'Enter a positive amount'
      : null;
  const errAlert =
    alert && (isNaN(alertN) || alertN < 1 || alertN > 100) ? '1–100' : null;
  const valid = name.trim() && limitPaise && limitPaise > 0 && !errAlert;
  return (
    <Sheet
      visible={!!budget}
      onClose={onClose}
      title={existing ? 'Edit budget' : 'New budget'}
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Food & Dining"
      />
      <SegmentedControl
        options={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'weekly', label: 'Weekly' },
        ]}
        value={period}
        onChange={setPeriod}
      />
      <Button
        label={
          category
            ? `Category: ${category.name}`
            : 'All spending (tap to pick a category)'
        }
        variant="outline"
        size="sm"
        onPress={() => setPicking(true)}
        style={styles.mtL}
      />
      <View style={styles.mtL} />
      <TextField
        label="Limit"
        value={limit}
        onChangeText={setLimit}
        keyboardType="decimal-pad"
        prefix="₹"
        error={errLimit}
      />
      <TextField
        label="Alert at (% used)"
        value={alert}
        onChangeText={setAlert}
        keyboardType="number-pad"
        error={errAlert}
      />
      <SwitchRow
        title="Roll over unused amount"
        subtitle="Money you didn't spend last period is added to this one"
        value={rollover}
        onValueChange={setRollover}
      />
      <View style={styles.mtL} />
      <Button
        label={existing ? 'Save' : 'Create budget'}
        disabled={!valid}
        onPress={async () => {
          const body = {
            name: name.trim(),
            period,
            category_id: category?.id ?? null,
            limit_paise: limitPaise!,
            alert_percent: alertN || 80,
            rollover,
          };
          const r = await mutate(
            api =>
              existing
                ? api.updateBudget(existing.id, body)
                : api.createBudget(body),
            { success: existing ? 'Budget saved' : 'Budget created' },
          );
          if (r) {
            onClose();
          }
        }}
      />
      {existing ? (
        <Button
          label="Delete budget"
          variant="danger"
          style={styles.mtSm}
          onPress={() => setConfirmDel(true)}
        />
      ) : null}
      <CategoryPickerSheet
        visible={picking}
        allowNone
        onClose={() => setPicking(false)}
        onPick={(c: Category | null) => {
          setCategory(c ? { id: c.id, name: c.name } : null);
          if (c && !name) {
            setName(c.name);
          }
          setPicking(false);
        }}
      />
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title="Delete budget?"
        body="Your transactions are not affected."
        confirmLabel="Delete"
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteBudget(existing!.id), {
            success: 'Budget deleted',
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Goals ----------------

export function GoalsScreen() {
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
      title="Savings goals"
      eyebrow="Set aside with intent"
      refreshing={goals.refreshing}
      onRefresh={goals.refetch}
      right={
        <Button
          label="New"
          size="sm"
          variant="outline"
          icon="plus"
          onPress={() => setCreating(true)}
        />
      }
    >
      <QueryView query={goals}>
        {list =>
          list.length === 0 ? (
            <EmptyState
              icon="plan"
              title="No goals yet"
              body="An emergency fund, a trip, a new phone — give your savings a name."
              actionLabel="Create goal"
              onAction={() => setCreating(true)}
            />
          ) : (
            <>
              {list.map(g => {
                const p = g.saved_paise / g.target_paise;
                return (
                  <Card key={g.id} style={styles.mb}>
                    <View style={styles.goalRow}>
                      <ProgressRing
                        size={96}
                        thickness={6}
                        progress={p}
                        color={p >= 1 ? colors.moneyIn : colors.gold}
                        accessibilityLabel={`${g.name} ${Math.round(
                          p * 100,
                        )} percent`}
                      >
                        <Text style={[type.heading, { color: colors.text }]}>
                          {Math.round(p * 100)}%
                        </Text>
                      </ProgressRing>
                      <View style={styles.goalText}>
                        <Text style={[type.heading, { color: colors.text }]}>
                          {g.name}
                        </Text>
                        <AmountText
                          paise={g.saved_paise}
                          size="md"
                          arrow={false}
                          color={colors.goldLight}
                        />
                        <Text
                          style={[type.caption, { color: colors.textMuted }]}
                        >
                          of{' '}
                          {formatPaise(g.target_paise, { decimals: 'never' })}
                          {g.target_date
                            ? ` · by ${formatDayKey(g.target_date, true)}`
                            : ''}
                        </Text>
                        {g.goal_type === 'sinking_fund' ? (
                          <Text
                            style={[type.caption, { color: colors.goldLight }]}
                          >
                            Sinking fund
                            {g.monthly_contribution_paise
                              ? ` · ${money(
                                  g.monthly_contribution_paise,
                                )}/month plan`
                              : ''}
                          </Text>
                        ) : g.goal_type === 'emergency' ? (
                          <Text
                            style={[type.caption, { color: colors.goldLight }]}
                          >
                            Emergency fund
                          </Text>
                        ) : null}
                        {g.saved_paise < g.target_paise ? (
                          <Text
                            style={[type.caption, { color: colors.textFaint }]}
                          >
                            {formatPaise(g.target_paise - g.saved_paise, {
                              decimals: 'never',
                            })}{' '}
                            to go
                          </Text>
                        ) : (
                          <Text
                            style={[type.caption, { color: colors.moneyIn }]}
                          >
                            ✓ Goal reached
                          </Text>
                        )}
                      </View>
                    </View>
                    <View style={[styles.row, styles.mt]}>
                      <Button
                        label="Add money"
                        size="sm"
                        style={styles.flex}
                        onPress={() => setContributing(g)}
                      />
                      <View style={styles.gap} />
                      <Button
                        label="Delete"
                        size="sm"
                        variant="ghost"
                        onPress={() => setDeleting(g)}
                      />
                    </View>
                  </Card>
                );
              })}
              <Text style={[type.caption, { color: colors.textFaint }]}>
                Goal savings are tracked here only — no money is moved.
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
        title={`Delete "${deleting?.name ?? ''}"?`}
        body="This removes the goal and its saved total."
        confirmLabel="Delete goal"
        onConfirm={async () => {
          const g = deleting!;
          setDeleting(null);
          await mutate(api => api.deleteGoal(g.id), {
            success: 'Goal deleted',
          });
        }}
      />
    </Screen>
  );
}

function GoalCreateSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('savings');
  const [monthly, setMonthly] = useState('');
  const t = parseRupeesToPaise(target);
  const m = parseRupeesToPaise(monthly);
  const dateErr = date && !isDayKey(date) ? 'Use YYYY-MM-DD' : null;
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
  return (
    <Sheet visible={visible} onClose={onClose} title="New goal">
      <SegmentedControl
        accessibilityLabel="Goal type"
        options={[
          { value: 'savings', label: 'Savings goal' },
          { value: 'sinking_fund', label: 'Sinking fund' },
        ]}
        value={goalType === 'emergency' ? 'savings' : goalType}
        onChange={setGoalType}
      />
      <Text
        style={[
          type.caption,
          styles.mtSm,
          styles.mb,
          { color: colors.textMuted },
        ]}
      >
        {goalType === 'sinking_fund'
          ? 'For a known future cost (insurance, Diwali, school fees): save a fixed amount every month.'
          : 'Save towards something at your own pace.'}
      </Text>
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Goa trip"
      />
      <TextField
        label="Target"
        value={target}
        onChangeText={setTarget}
        keyboardType="decimal-pad"
        prefix="₹"
      />
      <TextField
        label="Target date (optional)"
        value={date}
        onChangeText={setDate}
        placeholder="YYYY-MM-DD"
        error={dateErr}
        keyboardType="numbers-and-punctuation"
      />
      {goalType === 'sinking_fund' ? (
        <TextField
          label="Monthly contribution"
          value={monthly}
          onChangeText={setMonthly}
          keyboardType="decimal-pad"
          prefix="₹"
          hint={
            suggested
              ? `About ${formatPaise(suggested, {
                  decimals: 'never',
                })}/month reaches the target by the date`
              : 'Add a target date for a suggestion'
          }
        />
      ) : null}
      <Button
        label="Create goal"
        disabled={!name.trim() || !t || t <= 0 || !!dateErr}
        onPress={async () => {
          const r = await mutate(
            api =>
              api.createGoal({
                name: name.trim(),
                target_paise: t!,
                target_date: date || null,
                goal_type: goalType,
                monthly_contribution_paise:
                  goalType === 'sinking_fund' ? m ?? suggested ?? null : null,
              }),
            { success: 'Goal created' },
          );
          if (r) {
            setName('');
            setTarget('');
            setDate('');
            setMonthly('');
            setGoalType('savings');
            onClose();
          }
        }}
      />
    </Sheet>
  );
}

function ContributeSheet({
  goal,
  onClose,
}: {
  goal: Goal | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const [amount, setAmount] = useState('');
  const p = parseRupeesToPaise(amount);
  return (
    <Sheet
      visible={!!goal}
      onClose={onClose}
      title={`Add to ${goal?.name ?? ''}`}
    >
      <TextField
        label="Amount"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix="₹"
        autoFocus
      />
      <View style={styles.chips}>
        {[50000, 100000, 500000].map(v => (
          <Button
            key={v}
            label={formatPaise(v)}
            size="sm"
            variant="outline"
            onPress={() => setAmount(paiseToInput(v))}
            style={styles.chipBtn}
          />
        ))}
      </View>
      <Button
        label="Add"
        disabled={!p || p <= 0}
        onPress={async () => {
          const r = await mutate(api => api.contributeGoal(goal!.id, p!), {
            success: `${formatPaise(p!)} added`,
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
  flex: { flex: 1 },
  mb: { marginBottom: spacing.md },
  mt: { marginTop: spacing.lg },
  mtL: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  gap: { width: spacing.sm },
  goalRow: { flexDirection: 'row', alignItems: 'center' },
  goalText: { flex: 1, marginLeft: spacing.xl },
  chips: { flexDirection: 'row', marginBottom: spacing.lg },
  chipBtn: { marginRight: spacing.sm },
});
