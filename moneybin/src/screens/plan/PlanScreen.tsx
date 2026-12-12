import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  AmountText,
  Card,
  ErrorState,
  ListRow,
  LoadingSkeleton,
  ProgressBar,
  ProgressRing,
  Screen,
  SectionHeader,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useNav } from '../../navigation/NavContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { formatDayKey } from '../../utils/date';
import { formatPaise } from '../../utils/money';

export function PlanScreen() {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const budgets = useQuery(api => api.listBudgets(), []);
  const goals = useQuery(api => api.listGoals(), []);
  const recurring = useQuery(api => api.listRecurring(), []);
  const refunds = useQuery(api => api.listRefunds(), []);
  const refreshing = budgets.refreshing || goals.refreshing;
  const refetch = () => {
    budgets.refetch();
    goals.refetch();
    recurring.refetch();
    refunds.refetch();
  };

  const pendingRefunds = (refunds.data ?? []).filter(
    r => r.state === 'expected' || r.state === 'partial',
  );

  return (
    <Screen
      title={t('plan.title')}
      eyebrow={t('plan.eyebrow')}
      refreshing={refreshing}
      onRefresh={refetch}
    >
      <Card
        variant="gold"
        onPress={() => nav.push('SafeToSpend')}
        accessibilityLabel="Safe to spend calculator"
      >
        <Text style={[type.label, { color: colors.gold }]}>Safe to spend</Text>
        <Text
          style={[type.heading, { color: colors.text, marginTop: spacing.xs }]}
        >
          How much can I spend per day?
        </Text>
        <Text
          style={[
            type.small,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          Sets aside bills, loans due, savings and a buffer — then spreads the
          rest over the days left.
        </Text>
      </Card>

      <SectionHeader
        title={t('plan.budgets')}
        actionLabel="Manage"
        onAction={() => nav.push('Budgets')}
      />
      {budgets.loading ? (
        <LoadingSkeleton hero={false} rows={2} />
      ) : budgets.error && !budgets.data ? (
        <ErrorState error={budgets.error} onRetry={budgets.reload} compact />
      ) : (budgets.data ?? []).length === 0 ? (
        <Card onPress={() => nav.push('Budgets')}>
          <Text style={[type.body, { color: colors.textMuted }]}>
            No budgets yet — tap to set one.
          </Text>
        </Card>
      ) : (
        <Card>
          {(budgets.data ?? []).slice(0, 4).map((b, i) => {
            const ratio = b.spent_paise / b.limit_paise;
            return (
              <View key={b.id} style={i > 0 ? styles.mt : undefined}>
                <View style={styles.rowBetween}>
                  <Text style={[type.small, { color: colors.text }]}>
                    {b.name}
                  </Text>
                  <Text
                    style={[
                      type.caption,
                      { color: ratio > 1 ? colors.moneyOut : colors.textMuted },
                    ]}
                  >
                    {Math.round(ratio * 100)}%
                    {ratio > 1
                      ? ' — over'
                      : ratio * 100 >= b.alert_percent
                      ? ' — near limit'
                      : ''}
                  </Text>
                </View>
                <View style={styles.mtXs}>
                  <ProgressBar
                    progress={ratio}
                    marker={b.alert_percent / 100}
                    color={
                      ratio * 100 >= b.alert_percent
                        ? colors.warning
                        : colors.gold
                    }
                    accessibilityLabel={`${b.name} ${Math.round(
                      ratio * 100,
                    )} percent used`}
                  />
                </View>
              </View>
            );
          })}
        </Card>
      )}

      <SectionHeader
        title={t('plan.goals')}
        actionLabel="Manage"
        onAction={() => nav.push('Goals')}
      />
      {goals.loading ? (
        <LoadingSkeleton hero={false} rows={1} />
      ) : goals.error && !goals.data ? (
        <ErrorState error={goals.error} onRetry={goals.reload} compact />
      ) : (goals.data ?? []).length === 0 ? (
        <Card onPress={() => nav.push('Goals')}>
          <Text style={[type.body, { color: colors.textMuted }]}>
            No goals yet — tap to start saving for something.
          </Text>
        </Card>
      ) : (
        <View style={styles.goalRow}>
          {(goals.data ?? []).slice(0, 3).map(g => {
            const p = g.saved_paise / g.target_paise;
            return (
              <Card
                key={g.id}
                style={styles.goalCard}
                onPress={() => nav.push('Goals')}
                accessibilityLabel={`${g.name}, ${Math.round(
                  p * 100,
                )} percent saved`}
              >
                <ProgressRing size={72} thickness={5} progress={p}>
                  <Text
                    style={[
                      type.small,
                      { color: colors.text, fontWeight: '600' },
                    ]}
                  >
                    {Math.round(p * 100)}%
                  </Text>
                </ProgressRing>
                <Text
                  style={[
                    type.caption,
                    styles.goalName,
                    { color: colors.text },
                  ]}
                  numberOfLines={1}
                >
                  {g.name}
                </Text>
              </Card>
            );
          })}
        </View>
      )}

      <SectionHeader
        title={t('plan.bills')}
        actionLabel="Manage"
        onAction={() => nav.push('Recurring')}
      />
      <Card padded={false} style={styles.listCard}>
        {recurring.loading ? (
          <LoadingSkeleton hero={false} rows={2} />
        ) : recurring.error && !recurring.data ? (
          <ErrorState
            error={recurring.error}
            onRetry={recurring.reload}
            compact
          />
        ) : (recurring.data ?? []).filter(r => r.active).length === 0 ? (
          <ListRow
            title={t('plan.noBills')}
            subtitle={t('plan.noBillsSub')}
            onPress={() => nav.push('Recurring')}
            divider={false}
          />
        ) : (
          (recurring.data ?? [])
            .filter(r => r.active)
            .slice(0, 4)
            .map((r, i, arr) => (
              <ListRow
                key={r.id}
                title={r.name}
                subtitle={`Due ${formatDayKey(r.next_due)} · ${r.cadence}`}
                right={<AmountText paise={r.amount_paise} size="sm" />}
                divider={i < arr.length - 1}
              />
            ))
        )}
      </Card>

      <SectionHeader title={t('plan.more')} />
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title={t('plan.refunds')}
          subtitle={
            pendingRefunds.length
              ? `${pendingRefunds.length} waiting · ${formatPaise(
                  pendingRefunds.reduce((s, r) => s + r.expected_paise, 0),
                )}`
              : 'Nothing waiting'
          }
          chevron
          onPress={() => nav.push('Refunds')}
        />
        <ListRow
          title={t('plan.reports')}
          subtitle={t('plan.reportsSub')}
          chevron
          onPress={() => nav.push('Reports')}
        />
        <ListRow
          title={t('plan.import')}
          subtitle={t('plan.importSub')}
          chevron
          onPress={() => nav.push('Import')}
          divider={false}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mt: { marginTop: spacing.lg },
  mtXs: { marginTop: spacing.xs + 2 },
  goalRow: { flexDirection: 'row', marginHorizontal: -spacing.xs },
  goalCard: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  goalName: { marginTop: spacing.sm, textAlign: 'center' },
  listCard: { paddingHorizontal: spacing.lg },
});
