import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ActionTile,
  BigActionButton,
  Button,
  Card,
  ErrorState,
  LoadingSkeleton,
  MoreOptions,
  PlainEmptyState,
  ProgressBar,
  ProgressRing,
  Screen,
  SectionHeader,
  TileGrid,
} from '../../components';
import { useT } from '../../state/PrefsContext';
import { useNav } from '../../navigation/NavContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  BudgetAlertBanner,
  UpcomingDuesCard,
  useMoneyText,
} from '../insights/widgets';

export function PlanScreen() {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
  const { colors } = useTheme();
  const budgets = useQuery(api => api.listBudgets(), []);
  const goals = useQuery(api => api.listGoals(), []);
  const suggestions = useQuery(api => api.listRecurringSuggestions(), []);
  const refunds = useQuery(api => api.listRefunds(), []);
  const refreshing = budgets.refreshing || goals.refreshing;
  const refetch = () => {
    budgets.refetch();
    goals.refetch();
    suggestions.refetch();
    refunds.refetch();
  };

  const pendingRefunds = (refunds.data ?? []).filter(
    r => r.state === 'expected' || r.state === 'partial',
  );
  const nSugg = suggestions.data?.length ?? 0;

  return (
    <Screen
      title={t('plan.title')}
      subtitle={t('plan.sub')}
      guide={{
        key: 'plan',
        autoOpen: true,
        steps: [
          { glyph: 'goal', text: t('plan.guide.1') },
          { glyph: 'wallet', text: t('plan.guide.2') },
          { glyph: 'calendar', text: t('plan.guide.3') },
        ],
      }}
      refreshing={refreshing}
      onRefresh={refetch}
    >
      <BigActionButton
        glyph="calculator"
        label={t('plan.safe')}
        hint={t('plan.safeHint')}
        onPress={() => nav.push('SafeToSpend')}
        testID="plan-safe"
      />
      <BudgetAlertBanner max={3} />

      <SectionHeader title={t('plan.budgets')} />
      {budgets.loading ? (
        <LoadingSkeleton hero={false} rows={2} />
      ) : budgets.error && !budgets.data ? (
        <ErrorState error={budgets.error} onRetry={budgets.reload} compact />
      ) : (budgets.data ?? []).length === 0 ? (
        <PlainEmptyState
          glyph="goal"
          title={t('plan.noBudgets')}
          body={t('plan.noBudgetsBody')}
          actionLabel={t('plan.addBudget')}
          actionGlyph="plus"
          onAction={() => nav.push('Budgets')}
          testID="plan-budgets-empty"
        />
      ) : (
        <>
          <Card onPress={() => nav.push('Budgets')}>
            {(budgets.data ?? []).slice(0, 4).map((b, i) => {
              const ratio = b.limit_paise ? b.spent_paise / b.limit_paise : 0;
              const pct = Math.round(ratio * 100);
              const state =
                ratio > 1
                  ? t('plan.budgetOver')
                  : pct >= b.alert_percent
                  ? t('plan.budgetNear')
                  : '';
              return (
                <View
                  key={b.id}
                  style={i > 0 ? styles.mt : undefined}
                  accessible
                  accessibilityLabel={t('plan.budgetA11y', {
                    name: b.name,
                    pct,
                    state,
                  })}
                >
                  <View style={styles.rowBetween}>
                    <Text
                      style={[type.body, styles.flex, { color: colors.text }]}
                    >
                      {b.name}
                    </Text>
                    <Text
                      style={[
                        type.body,
                        {
                          color:
                            ratio > 1
                              ? colors.moneyOut
                              : state
                              ? colors.warning
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {t('plan.budgetPct', { pct })}
                    </Text>
                  </View>
                  {state ? (
                    <Text
                      style={[
                        type.caption,
                        { color: ratio > 1 ? colors.moneyOut : colors.warning },
                      ]}
                    >
                      ⚠ {state}
                    </Text>
                  ) : null}
                  <View style={styles.mtXs}>
                    <ProgressBar
                      progress={ratio}
                      marker={b.alert_percent / 100}
                      color={
                        pct >= b.alert_percent ? colors.warning : colors.gold
                      }
                    />
                  </View>
                </View>
              );
            })}
          </Card>
          <Button
            label={`${t('plan.budgetsSee')} ›`}
            variant="outline"
            onPress={() => nav.push('Budgets')}
            style={styles.mtSm}
            testID="plan-budgets"
          />
        </>
      )}

      <SectionHeader title={t('plan.goals')} />
      {goals.loading ? (
        <LoadingSkeleton hero={false} rows={1} />
      ) : goals.error && !goals.data ? (
        <ErrorState error={goals.error} onRetry={goals.reload} compact />
      ) : (goals.data ?? []).length === 0 ? (
        <PlainEmptyState
          glyph="wallet"
          title={t('plan.noGoals')}
          body={t('plan.noGoalsBody')}
          actionLabel={t('plan.addGoal')}
          actionGlyph="plus"
          onAction={() => nav.push('Goals')}
          testID="plan-goals-empty"
        />
      ) : (
        <>
          <View style={styles.goalRow}>
            {(goals.data ?? []).slice(0, 3).map(g => {
              const p = g.target_paise ? g.saved_paise / g.target_paise : 0;
              return (
                <Card
                  key={g.id}
                  style={styles.goalCard}
                  onPress={() => nav.push('Goals')}
                  accessibilityLabel={t('plan.goalA11y', {
                    name: g.name,
                    pct: Math.round(p * 100),
                  })}
                >
                  <ProgressRing size={72} thickness={6} progress={p}>
                    <Text style={[type.bodyStrong, { color: colors.text }]}>
                      {Math.round(p * 100)}%
                    </Text>
                  </ProgressRing>
                  <Text
                    style={[type.body, styles.goalName, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {g.name}
                  </Text>
                </Card>
              );
            })}
          </View>
          <Button
            label={`${t('plan.goalsSee')} ›`}
            variant="outline"
            onPress={() => nav.push('Goals')}
            style={styles.mtSm}
            testID="plan-goals"
          />
        </>
      )}

      <SectionHeader title={t('plan.bills')} />
      <UpcomingDuesCard />
      <Button
        icon="calendar" label={`${t('plan.billsSee')} ›`}
        variant="outline"
        onPress={() => nav.push('Recurring')}
        style={styles.mtSm}
        testID="plan-recurring"
      />
      <Text style={[type.caption, styles.mtXs, { color: colors.textMuted }]}>
        {t('plan.billsSeeHint')}
      </Text>

      <SectionHeader title={t('plan.look')} />
      <TileGrid>
        <ActionTile
          glyph="plan"
          title={t('plan.tile.reports')}
          subtitle={t('plan.tile.reportsSub')}
          onPress={() => nav.push('Reports')}
          testID="plan-tile-reports"
        />
        <ActionTile
          glyph="sparkle"
          title={t('plan.tile.forecast')}
          subtitle={t('plan.tile.forecastSub')}
          onPress={() => nav.push('Forecast')}
          testID="plan-tile-forecast"
        />
        <ActionTile
          glyph="undo"
          title={t('plan.tile.refunds')}
          subtitle={
            pendingRefunds.length
              ? t('plan.tile.refundsSub', {
                  n: pendingRefunds.length,
                  amount: money(
                    pendingRefunds.reduce((x, r) => x + r.expected_paise, 0),
                  ),
                })
              : t('plan.tile.refundsNone')
          }
          highlight={pendingRefunds.length > 0}
          onPress={() => nav.push('Refunds')}
          testID="plan-tile-refunds"
        />
        <ActionTile
          glyph="tag"
          title={t('plan.tile.leaks')}
          subtitle={t('plan.tile.leaksSub')}
          onPress={() => nav.push('MoneyLeaks')}
          testID="plan-tile-leaks"
        />
        <ActionTile
          glyph="repeat"
          title={t('plan.tile.subs')}
          subtitle={
            nSugg
              ? t('plan.tile.subsNew', { n: nSugg })
              : t('plan.tile.subsSub')
          }
          highlight={nSugg > 0}
          onPress={() => nav.push('Subscriptions')}
          testID="plan-tile-subs"
        />
        <ActionTile
          glyph="receipt"
          title={t('plan.tile.import')}
          subtitle={t('plan.tile.importSub')}
          onPress={() => nav.push('Import')}
          testID="plan-tile-import"
        />
      </TileGrid>

      <MoreOptions label={t('plan.moreTools')} testID="plan-more">
        <TileGrid>
          <ActionTile
            glyph="swap"
            title={t('plan.tile.compare')}
            subtitle={t('plan.tile.compareSub')}
            onPress={() => nav.push('ComparePeriods')}
            testID="plan-tile-compare"
          />
          <ActionTile
            glyph="health"
            title={t('plan.tile.emergency')}
            subtitle={t('plan.tile.emergencySub')}
            onPress={() => nav.push('EmergencyFund')}
            testID="plan-tile-emergency"
          />
          <ActionTile
            glyph="home"
            title={t('plan.tile.worth')}
            subtitle={t('plan.tile.worthSub')}
            onPress={() => nav.push('NetWorth')}
            testID="plan-tile-worth"
          />
          <ActionTile
            glyph="calendar"
            title={t('plan.tile.year')}
            subtitle={t('plan.tile.yearSub')}
            onPress={() => nav.push('AnnualSummary')}
            testID="plan-tile-year"
          />
          <ActionTile
            glyph="settings"
            title={t('plan.tile.settings')}
            subtitle={t('plan.tile.settingsSub')}
            onPress={() => nav.push('PlanningSettings')}
            testID="plan-tile-settings"
          />
        </TileGrid>
      </MoreOptions>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  flex: { flex: 1 },
  mt: { marginTop: spacing.lg },
  mtSm: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs + 2 },
  goalRow: { flexDirection: 'row', marginHorizontal: -spacing.xs },
  goalCard: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  goalName: { marginTop: spacing.sm, textAlign: 'center' },
});
