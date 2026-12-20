import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Recurring, RecurringType } from '../../api/types';
import {
  AmountText,
  Badge,
  Card,
  Chip,
  EmptyState,
  ListRow,
  PrimaryButton,
  QueryView,
  Screen,
  SectionHeader,
} from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import { addDaysToKey, formatDayKey, istDayKey } from '../../utils/date';
import { SuggestionCard } from '../insights/MoneyHabits';
import { dueTypeLabel, dueWhen, useMoneyText } from '../insights/widgets';
import { RecurringSheet } from '../plan/PlanTools';

export type RegularFilter = 'all' | 'bill' | 'emi' | 'subscription';
const FILTERS: RegularFilter[] = ['all', 'bill', 'emi', 'subscription'];

const kindOf = (r: Recurring): RecurringType => r.type ?? 'bill';
const inFilter = (r: Recurring, f: RegularFilter) =>
  f === 'all' ||
  (f === 'bill' ? kindOf(r) === 'bill' || kindOf(r) === 'card_bill' : kindOf(r) === f);

/**
 * ONE list for bills, EMIs and subscriptions (it replaces "Bills & EMIs", "Subscriptions" and "Coming up").
 * Add / change / pause a payment, see what is due in 30 days, and add the ones we found in your payments.
 */
export function RegularPaymentsScreen({
  params,
}: {
  params?: { filter?: RegularFilter } | undefined;
}) {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
  const { colors } = useTheme();
  const mutate = useMutate();
  const [filter, setFilter] = useState<RegularFilter>(params?.filter ?? 'all');
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const list = useQuery(api => api.listRecurring(), []);
  const dues = useQuery(api => api.getUpcomingDues(30), []);
  const found = useQuery(api => api.listRecurringSuggestions(), []);
  const today = istDayKey(new Date());
  const soonDay = addDaysToKey(today, 7);
  const loans = (dues.data?.items ?? []).filter(d => d.source === 'obligation');

  return (
    <Screen
      back
      title={t('v5.r.title')}
      refreshing={list.refreshing}
      onRefresh={() => {
        list.refetch();
        dues.refetch();
        found.refetch();
      }}
    >
      {dues.data ? (
        <Card style={styles.summary}>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {t('v5.r.next30')}
          </Text>
          <AmountText
            paise={dues.data.total_paise}
            size="large"
            arrow={false}
            decimals="never"
            color={colors.text}
          />
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {t('v5.r.count', { n: dues.data.items.length })}
          </Text>
        </Card>
      ) : null}

      <View style={styles.chips}>
        {FILTERS.map(f => (
          <Chip
            key={f}
            compact
            label={t(`v5.r.f.${f}` as StringKey)}
            selected={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </View>

      <QueryView query={list}>
        {items => {
          const shown = items.filter(r => inFilter(r, filter));
          return shown.length === 0 && loans.length === 0 ? (
            <EmptyState
              icon="calendar"
              title={t('v5.r.empty')}
              actionLabel={t('v5.r.add')}
              onAction={() => setEditing('new')}
            />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {shown.map((r, i) => {
                const when = r.active
                  ? t('v5.r.due', { date: formatDayKey(r.next_due, true) })
                  : t('v5.r.paused');
                const cad = t(`plan.r.cad.${r.cadence}` as StringKey);
                const kind = t(
                  `v5.r.f.${kindOf(r) === 'card_bill' ? 'bill' : kindOf(r)}` as StringKey,
                );
                return (
                  <ListRow
                    key={r.id}
                    title={r.name}
                    subtitle={`${when} · ${cad} · ${kind}`}
                    accessibilityLabel={t('plan.r.rowA11y', {
                      name: r.name,
                      amount: money(r.amount_paise),
                      when,
                      cadence: cad,
                    })}
                    right={
                      <View style={styles.right}>
                        <AmountText paise={r.amount_paise} size="sm" muted={!r.active} />
                        {r.active && r.next_due <= soonDay ? (
                          <Badge label={t('v5.r.soon')} tone="warning" />
                        ) : null}
                      </View>
                    }
                    onPress={() => setEditing(r)}
                    onLongPress={() =>
                      mutate(api => api.updateRecurring(r.id, { active: !r.active }), {
                        success: t(r.active ? 'plan.r.pausedT' : 'plan.r.resumedT'),
                      })
                    }
                    divider={i < shown.length - 1 || (filter === 'all' && loans.length > 0)}
                  />
                );
              })}
              {filter === 'all'
                ? loans.map((d, i) => (
                    <ListRow
                      key={`${d.id}-${d.due_date}`}
                      title={d.name}
                      subtitle={`${dueWhen(d, t)} · ${dueTypeLabel(t, d.type)}`}
                      right={<AmountText paise={d.amount_paise} size="sm" decimals="never" />}
                      onPress={() => nav.push('Money', { tab: 'pay' })}
                      divider={i < loans.length - 1}
                    />
                  ))
                : null}
            </Card>
          );
        }}
      </QueryView>

      <PrimaryButton
        icon="plus"
        label={t('v5.r.add')}
        onPress={() => setEditing('new')}
        testID="recurring-new"
        style={styles.mt}
      />

      {(found.data ?? []).length > 0 ? (
        <>
          <SectionHeader title={t('v5.r.found')} />
          {(found.data ?? []).map(s => (
            <SuggestionCard key={s.key} s={s} />
          ))}
        </>
      ) : null}

      <RecurringSheet item={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

/** Old "Subscriptions" route: the same list, opened on the Subscriptions filter. */
export function SubscriptionsAlias() {
  return <RegularPaymentsScreen params={{ filter: 'subscription' }} />;
}

const styles = StyleSheet.create({
  summary: { marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: spacing.xs },
  listCard: { paddingHorizontal: spacing.lg },
  right: { alignItems: 'flex-end' },
  mt: { marginTop: spacing.lg },
});
