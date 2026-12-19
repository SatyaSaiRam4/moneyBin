import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AccountFilter, SavingsReport } from '../../api/reportsApi';
import type { Goal } from '../../api/types';
import {
  InfoTip,
  AmountText,
  BigActionButton,
  Button,
  Card,
  ErrorState,
  InfoNote,
  LoadingSkeleton,
  PlainEmptyState,
  ProgressBar,
  SectionHeader,
  Sheet,
  TextField,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDayKey, istDayKey, monthLabel } from '../../utils/date';
import { paiseToInput, parseRupeesToPaise } from '../../utils/money';
import { useMoneyText } from '../insights/widgets';
import { ContributeSheet, GoalCreateSheet } from '../plan/BudgetsGoals';
import { resolveRange, type RangeSel } from './logic';
import { useReportQuery } from './useReportQuery';

export function SavingsTab({
  range,
  account,
}: {
  range: RangeSel;
  account: AccountFilter;
}) {
  const t = useT();
  const { colors } = useTheme();
  const money = useMoneyText();
  const r = resolveRange(range);
  const q = useReportQuery(
    api =>
      api.getSavingsReport({ from: r.from, to: r.to, account_id: account }),
    `${r.from}|${r.to}|${account}`,
  );
  const goals = useQuery(api => api.listGoals(), []);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState<Goal | null>(null);
  const [editing, setEditing] = useState<Goal | null>(null);

  const rep = q.data;
  const goalList = goals.data ?? [];
  const reached = goalList.filter(g => g.saved_paise >= g.target_paise).length;
  const goalsSaved = goalList.reduce((s, g) => s + g.saved_paise, 0);

  return (
    <View>
      {q.stale ? (
        <View style={styles.mb}>
          <InfoNote tone="warning" text={t('rep.offline')} />
        </View>
      ) : null}
      {q.loading ? (
        <LoadingSkeleton rows={3} />
      ) : q.error && !rep ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : rep ? (
        <>
          <Hero rep={rep} />
          <Months rep={rep} />
          <SectionHeader title={t('rep.s.separate')} />
          <Card>
            <View style={styles.labelRow}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>
                {t('rep.s.saved')}
              </Text>
              <InfoTip tipKeys={['tip.goalSaved']} about={t('rep.s.saved')} />
            </View>
            <AmountText paise={goalsSaved} size="large" decimals="never" />
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {t('rep.s.savedHint')}
            </Text>
          </Card>
          <Card style={styles.mtSm}>
            <View style={styles.labelRow}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>
                {t('rep.s.expected')}
              </Text>
              <InfoTip tipKeys={['tip.toReceive']} about={t('rep.s.expected')} />
            </View>
            <AmountText paise={rep.expected_paise} size="large" decimals="never" />
            <Text style={[type.caption, { color: colors.textMuted }]}>
              {t('rep.s.expectedHint')}
            </Text>
          </Card>
          <Card style={styles.mtSm}>
            <View style={styles.labelRow}>
              <Text style={[type.bodyStrong, { color: colors.text }]}>
                {t('rep.s.banks')}
              </Text>
              <InfoTip tipKeys={['tip.bankBalance']} about={t('rep.s.banks')} />
            </View>
            {rep.bank_balances.length === 0 ? (
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t('rep.s.noBanks')}
              </Text>
            ) : (
              rep.bank_balances.map(b => (
                <Text
                  key={b.account_id}
                  style={[type.body, styles.mtXs, { color: colors.text }]}
                >
                  {t('rep.s.bankRow', {
                    label: b.label,
                    amount: money(b.balance_paise ?? 0),
                    date: b.as_of ? formatDayKey(istDayKey(b.as_of), true) : '—',
                  })}
                </Text>
              ))
            )}
            <Text style={[type.caption, styles.mtXs, { color: colors.textMuted }]}>
              {t('rep.s.banksHint')}
            </Text>
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('rep.g.title')} tipKeys={['tip.goals']} />
      {goals.loading ? (
        <LoadingSkeleton hero={false} rows={2} />
      ) : goals.error && !goals.data ? (
        <ErrorState error={goals.error} onRetry={goals.reload} compact />
      ) : goalList.length === 0 ? (
        <PlainEmptyState
          glyph="🐷"
          title={t('rep.g.none')}
          body={t('rep.g.noneBody')}
          actionLabel={t('rep.g.new')}
          actionGlyph="＋"
          onAction={() => setCreating(true)}
          testID="rep-goal-empty"
        />
      ) : (
        <>
          <Text style={[type.body, styles.mb, { color: colors.textMuted }]}>
            {t('rep.g.done', { done: reached, n: goalList.length })}
          </Text>
          {goalList.map(g => {
            const p = g.target_paise ? g.saved_paise / g.target_paise : 0;
            const pct = Math.round(p * 100);
            return (
              <Card key={g.id} style={styles.mb}>
                <Text style={[type.heading, { color: colors.text }]}>
                  {g.name}
                </Text>
                <Text style={[type.body, { color: colors.text }]}>
                  {t('rep.g.of', {
                    saved: money(g.saved_paise),
                    target: money(g.target_paise),
                    pct,
                  })}
                </Text>
                <View style={styles.mtXs}>
                  <ProgressBar
                    progress={p}
                    height={10}
                    color={p >= 1 ? colors.moneyIn : colors.accent}
                  />
                </View>
                {p >= 1 ? (
                  <Text style={[type.bodyStrong, { color: colors.moneyIn }]}>
                    {t('rep.g.reached')}
                  </Text>
                ) : null}
                <View style={styles.row}>
                  <View style={styles.flex}>
                    <Button
                      label={`💰 ${t('rep.g.add')}`}
                      onPress={() => setAdding(g)}
                      accessibilityHint={t('rep.g.addA11y', { name: g.name })}
                      testID={`rep-goal-add-${g.id}`}
                    />
                  </View>
                  <View style={styles.gap} />
                  <View style={styles.flex}>
                    <Button
                      label={`✏️ ${t('rep.g.change')}`}
                      variant="outline"
                      onPress={() => setEditing(g)}
                      accessibilityHint={t('rep.g.changeA11y', { name: g.name })}
                      testID={`rep-goal-edit-${g.id}`}
                    />
                  </View>
                </View>
              </Card>
            );
          })}
          <BigActionButton
            glyph="＋"
            label={t('rep.g.new')}
            variant="secondary"
            onPress={() => setCreating(true)}
            testID="rep-goal-new"
          />
        </>
      )}
      <GoalCreateSheet visible={creating} onClose={() => setCreating(false)} />
      <ContributeSheet goal={adding} onClose={() => setAdding(null)} />
      <GoalEditSheet goal={editing} onClose={() => setEditing(null)} />
    </View>
  );
}

function Hero({ rep }: { rep: SavingsReport }) {
  const t = useT();
  const { colors } = useTheme();
  const money = useMoneyText();
  const left = rep.left_over_paise;
  const pct = rep.savings_percent;
  return (
    <>
      <Card variant="gold">
        <View
          accessible
          accessibilityLabel={t('rep.s.leftA11y', {
            label: t('rep.s.left'),
            amount: money(left),
          })}
        >
          <View style={styles.labelRow}>
            <Text style={[type.lead, { color: colors.textMuted }]}>
              {t('rep.s.left')}
            </Text>
            <InfoTip tipKeys={['tip.leftOver']} about={t('rep.s.left')} />
          </View>
          <AmountText
            paise={Math.abs(left)}
            direction={left >= 0 ? 'in' : 'out'}
            size="hero"
            decimals="never"
          />
          <Text style={[type.body, { color: colors.textMuted }]}>
            {left < 0
              ? t('rep.s.leftNeg', { amount: money(-left) })
              : t('rep.s.leftSub')}
          </Text>
        </View>
        <View style={[styles.row, styles.mtSm]}>
          <View style={styles.flex}>
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('rep.s.got')}
            </Text>
            <AmountText paise={rep.income_paise} direction="in" size="md" decimals="never" />
          </View>
          <View style={styles.flex}>
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('rep.s.spent')}
            </Text>
            <AmountText paise={rep.expense_paise} direction="out" size="md" decimals="never" />
          </View>
        </View>
      </Card>
      <Card style={styles.mtSm}>
        {pct === null ? (
          <Text style={[type.body, { color: colors.text }]}>
            {t('rep.s.pctNone')}
          </Text>
        ) : (
          <>
            <View style={styles.labelRow}>
              <Text style={[type.bodyStrong, styles.flex, { color: colors.text }]}>
                {t('rep.s.pct', { pct })}
              </Text>
              <InfoTip tipKeys={['tip.savePct']} about={t('rep.s.pct', { pct })} />
            </View>
            <View style={styles.mtXs}>
              <ProgressBar
                progress={Math.max(0, pct) / 100}
                height={10}
                color={pct >= 20 ? colors.moneyIn : colors.warning}
              />
            </View>
          </>
        )}
      </Card>
    </>
  );
}

/** Last 6 months: two bars per month, with words and amounts. */
function Months({ rep }: { rep: SavingsReport }) {
  const t = useT();
  const { colors } = useTheme();
  const money = useMoneyText();
  const max = Math.max(
    1,
    ...rep.months.map(m => Math.max(m.income_paise, m.expense_paise)),
  );
  return (
    <>
      <SectionHeader title={t('rep.s.months')} />
      <Card>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('rep.s.monthsSub')}
        </Text>
        {rep.months.map(m => (
          <View
            key={m.month}
            style={styles.mtSm}
            accessible
            accessibilityLabel={t('rep.s.monthRow', {
              month: monthLabel(m.month),
              got: money(m.income_paise),
              spent: money(m.expense_paise),
            })}
          >
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {monthLabel(m.month)}
            </Text>
            <Text style={[type.caption, { color: colors.moneyIn }]}>
              {t('rep.s.got')}: {money(m.income_paise)}
            </Text>
            <ProgressBar progress={m.income_paise / max} height={8} color={colors.moneyIn} />
            <Text style={[type.caption, styles.mtXs, { color: colors.moneyOut }]}>
              {t('rep.s.spent')}: {money(m.expense_paise)}
            </Text>
            <ProgressBar progress={m.expense_paise / max} height={8} color={colors.moneyOut} />
          </View>
        ))}
      </Card>
    </>
  );
}

function GoalEditSheet({
  goal,
  onClose,
}: {
  goal: Goal | null;
  onClose: () => void;
}) {
  const t = useT();
  const mutate = useMutate();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  useEffect(() => {
    if (goal) {
      setName(goal.name);
      setTarget(paiseToInput(goal.target_paise));
    }
  }, [goal]);
  const paise = parseRupeesToPaise(target);
  const valid = name.trim().length > 0 && paise !== null && paise > 0;
  return (
    <Sheet visible={!!goal} onClose={onClose} title={t('rep.g.edit')}>
      <TextField
        label={t('rep.g.name')}
        value={name}
        onChangeText={setName}
        testID="rep-goal-name"
      />
      <TextField
        label={t('rep.g.target')}
        value={target}
        onChangeText={setTarget}
        keyboardType="numeric"
        testID="rep-goal-target"
      />
      <BigActionButton
        glyph="✓"
        label={t('rep.g.save')}
        disabled={!valid}
        onPress={async () => {
          const g = goal!;
          onClose();
          await mutate(
            api =>
              api.updateGoal(g.id, {
                name: name.trim(),
                target_paise: paise as number,
              }),
            { success: t('rep.g.saved') },
          );
        }}
        testID="rep-goal-save"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  gap: { width: spacing.sm },
  mb: { marginBottom: spacing.md },
  mtSm: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs },
});
