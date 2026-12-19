import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  AccountFilter,
  SpendGroup,
  SpendRow,
} from '../../api/reportsApi';
import type { Budget } from '../../api/types';
import {
  AmountText,
  BigActionButton,
  Card,
  Chip,
  ErrorState,
  InfoNote,
  LoadingSkeleton,
  PlainEmptyState,
  ProgressBar,
  SectionHeader,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { monthLabel } from '../../utils/date';
import { BudgetAlertBanner, useMoneyText } from '../insights/widgets';
import { BudgetSheet } from '../plan/BudgetsGoals';
import {
  budgetState,
  canStepLater,
  compareSpend,
  baseMonth,
  paymentsFilter,
  resolveRange,
  stepMonth,
  type RangeSel,
} from './logic';
import { useReportQuery } from './useReportQuery';

const VIEWS: { key: SpendGroup; label: Parameters<ReturnType<typeof useT>>[0] }[] = [
  { key: 'category', label: 'rep.v.category' },
  { key: 'person', label: 'rep.v.person' },
  { key: 'bank', label: 'rep.v.bank' },
  { key: 'app', label: 'rep.v.app' },
];

export function SpendingTab({
  range,
  onRange,
  account,
}: {
  range: RangeSel;
  onRange: (r: RangeSel) => void;
  account: AccountFilter;
}) {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const money = useMoneyText();
  const [group, setGroup] = useState<SpendGroup>('category');
  const r = resolveRange(range);
  const q = useReportQuery(
    api =>
      api.getSpendingReport({
        from: r.from,
        to: r.to,
        account_id: account,
        group_by: group,
      }),
    `${r.from}|${r.to}|${account}|${group}`,
  );
  const rep = q.data;
  const maxRow = Math.max(1, ...(rep?.rows ?? []).map(x => x.total_paise));
  const later = canStepLater(range);
  const monthName = monthLabel(baseMonth(range));

  const openRows = (row?: SpendRow) =>
    nav.push('Transactions', {
      filter: paymentsFilter(group, row?.key ?? 'none', r, account),
    });

  const cmp = rep ? compareSpend(rep.expense_paise, rep.previous.expense_paise) : null;

  return (
    <View>
      <View style={styles.stepper}>
        <Pressable
          onPress={() => onRange(stepMonth(range, -1))}
          accessibilityRole="button"
          accessibilityLabel={t('rep.m.earlierA11y')}
          style={styles.stepBtn}
          testID="rep-earlier"
        >
          <Text style={[type.button, { color: colors.accent }]}>{t('rep.m.earlier')}</Text>
        </Pressable>
        <Text style={[type.heading, styles.stepLabel, { color: colors.text }]}>
          {monthName}
        </Text>
        <Pressable
          onPress={() => later && onRange(stepMonth(range, 1))}
          accessibilityRole="button"
          accessibilityLabel={t('rep.m.laterA11y')}
          accessibilityState={{ disabled: !later }}
          style={[styles.stepBtn, !later && styles.off]}
          testID="rep-later"
        >
          <Text style={[type.button, { color: colors.accent }]}>{t('rep.m.later')}</Text>
        </Pressable>
      </View>

      <View style={styles.chips}>
        {VIEWS.map(v => (
          <Chip
            key={v.key}
            label={t(v.label)}
            selected={group === v.key}
            onPress={() => setGroup(v.key)}
          />
        ))}
      </View>

      {q.stale ? (
        <View style={styles.mb}>
          <InfoNote tone="warning" text={t('rep.offline')} />
        </View>
      ) : null}
      {q.loading ? (
        <LoadingSkeleton rows={4} />
      ) : q.error && !rep ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : rep ? (
        <>
          <Card variant="gold">
            <Text style={[type.lead, { color: colors.textMuted }]}>
              {t('rep.w.total')}
            </Text>
            <AmountText paise={rep.expense_paise} direction="out" size="hero" decimals="never" />
            <Text style={[type.body, styles.mtXs, { color: colors.text }]}>
              {cmp?.kind === 'more'
                ? t('rep.w.more', {
                    amount: money(cmp.diff),
                    prev: money(rep.previous.expense_paise),
                  })
                : cmp?.kind === 'less'
                ? t('rep.w.less', {
                    amount: money(cmp.diff),
                    prev: money(rep.previous.expense_paise),
                  })
                : cmp?.kind === 'same'
                ? t('rep.w.same')
                : t('rep.w.noPrev')}
            </Text>
          </Card>

          {rep.rows.length === 0 ? (
            <View style={styles.mtSm}>
              <PlainEmptyState
                glyph="📭"
                title={t('rep.w.none')}
                body={t('rep.w.noneBody')}
              />
            </View>
          ) : (
            <Card style={styles.mtSm}>
              {rep.rows.map((row, i) => (
                <Pressable
                  key={row.key}
                  onPress={() => openRows(row)}
                  accessibilityRole="button"
                  accessibilityLabel={t('rep.w.rowA11y', {
                    label: row.label,
                    amount: money(row.total_paise),
                    pct: row.percent,
                  })}
                  style={[styles.row, i > 0 && styles.rowSep, i > 0 && { borderTopColor: colors.border }]}
                  testID={`rep-row-${row.key}`}
                >
                  <View style={styles.rowHead}>
                    <Text style={[type.body, styles.flex, { color: colors.text }]} numberOfLines={2}>
                      {row.label}
                    </Text>
                    <Text style={[type.bodyStrong, { color: colors.text }]}>
                      {money(row.total_paise)} · {row.percent}%
                    </Text>
                  </View>
                  <ProgressBar progress={row.total_paise / maxRow} height={8} />
                  <Text style={[type.caption, { color: colors.textMuted }]}>
                    {row.count === 1
                      ? t('rep.w.count1')
                      : t('rep.w.count', { n: row.count })}
                  </Text>
                </Pressable>
              ))}
            </Card>
          )}

          {rep.biggest.length > 0 ? (
            <>
              <SectionHeader title={t('rep.w.biggest')} />
              <Card>
                {rep.biggest.map((b, i) => (
                  <Pressable
                    key={b.id}
                    onPress={() => nav.push('TransactionDetail', { id: b.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`${b.label}, ${money(b.amount_paise)}`}
                    style={[styles.rowHead, styles.big, i > 0 && styles.rowSep, i > 0 && { borderTopColor: colors.border }]}
                  >
                    <Text style={[type.body, styles.flex, { color: colors.text }]} numberOfLines={2}>
                      {b.label}
                    </Text>
                    <Text style={[type.bodyStrong, { color: colors.moneyOut }]}>
                      {money(b.amount_paise)}
                    </Text>
                  </Pressable>
                ))}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      <BudgetSection />
    </View>
  );
}

function BudgetSection() {
  const t = useT();
  const { colors } = useTheme();
  const money = useMoneyText();
  const q = useQuery(api => api.listBudgets(), []);
  const [sheet, setSheet] = useState<Budget | 'new' | null>(null);
  const list = q.data ?? [];
  return (
    <>
      <SectionHeader title={t('rep.b.title')} tipKeys={['tip.limit']} />
      <Text style={[type.body, styles.mbSm, { color: colors.textMuted }]}>
        {t('rep.b.sub')}
      </Text>
      <BudgetAlertBanner max={3} />
      {q.loading ? (
        <LoadingSkeleton hero={false} rows={2} />
      ) : q.error && !q.data ? (
        <ErrorState error={q.error} onRetry={q.reload} compact />
      ) : list.length === 0 ? (
        <PlainEmptyState
          glyph="🎯"
          title={t('rep.b.none')}
          body={t('rep.b.noneBody')}
          actionLabel={t('rep.b.set')}
          actionGlyph="＋"
          onAction={() => setSheet('new')}
          testID="rep-budget-empty"
        />
      ) : (
        <>
          <Card>
            {list.map((b, i) => {
              const limit = b.effective_limit_paise ?? b.limit_paise;
              const st = budgetState(b.spent_paise, limit);
              const color =
                st === 'over'
                  ? colors.moneyOut
                  : st === 'near'
                  ? colors.warning
                  : colors.moneyIn;
              const state =
                st === 'over'
                  ? t('rep.b.over', { amount: money(b.spent_paise - limit) })
                  : st === 'near'
                  ? t('rep.b.near')
                  : t('rep.b.ok');
              const of = t('rep.b.of', {
                spent: money(b.spent_paise),
                limit: money(limit),
              });
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setSheet(b)}
                  accessibilityRole="button"
                  accessibilityLabel={t('rep.b.rowA11y', {
                    name: b.category_name ?? b.name,
                    spent: money(b.spent_paise),
                    limit: money(limit),
                    state,
                  })}
                  style={[styles.row, i > 0 && styles.rowSep, i > 0 && { borderTopColor: colors.border }]}
                  testID={`rep-budget-${b.id}`}
                >
                  <View style={styles.rowHead}>
                    <Text style={[type.bodyStrong, styles.flex, { color: colors.text }]} numberOfLines={2}>
                      {b.category_name ?? b.name}
                      {b.period === 'weekly' ? ` (${t('rep.b.week')})` : ''}
                    </Text>
                    <Text style={[type.body, { color: colors.text }]}>{of}</Text>
                  </View>
                  <ProgressBar progress={limit ? b.spent_paise / limit : 0} height={10} color={color} />
                  <Text style={[type.bodyStrong, { color }]}>{state}</Text>
                </Pressable>
              );
            })}
          </Card>
          <Text style={[type.caption, styles.mtXs, { color: colors.textMuted }]}>
            {t('rep.b.note')}
          </Text>
          <View style={styles.mtSm}>
            <BigActionButton
              glyph="＋"
              label={t('rep.b.set')}
              variant="secondary"
              onPress={() => setSheet('new')}
              testID="rep-budget-new"
            />
          </View>
        </>
      )}
      <BudgetSheet budget={sheet} onClose={() => setSheet(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mb: { marginBottom: spacing.md },
  mbSm: { marginBottom: spacing.sm },
  mtSm: { marginTop: spacing.sm },
  mtXs: { marginTop: spacing.xs },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  stepBtn: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { flex: 1, textAlign: 'center' },
  off: { opacity: 0.3 },
  row: { minHeight: MIN_TOUCH, paddingVertical: spacing.sm },
  rowSep: { borderTopWidth: StyleSheet.hairlineWidth },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  big: { minHeight: MIN_TOUCH, paddingVertical: spacing.sm },
});
