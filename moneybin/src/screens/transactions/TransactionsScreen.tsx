import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type {
  AppSource,
  Category,
  Transaction,
  TransactionFilters,
  TxnKind,
  TxnStatus,
} from '../../api/types';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Fab,
  Icon,
  ListRow,
  QueryView,
  Screen,
  Sheet,
  TextField,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useData } from '../../state/DataContext';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { spacing, type, useTheme } from '../../theme';
import {
  addDaysToKey,
  dayHeading,
  istDayKey,
  istMonthKey,
  monthRange,
  shiftMonth,
} from '../../utils/date';
import {
  APP_LABELS,
  KIND_LABELS,
  ALL_KINDS,
  STATUS_LABELS,
} from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import { CategoryPickerSheet } from '../shared/Pickers';

type DateRange = 'all' | '7d' | 'month' | 'last_month' | '90d';
const DATE_LABELS: Record<DateRange, string> = {
  all: 'Any date',
  '7d': 'Last 7 days',
  month: 'This month',
  last_month: 'Last month',
  '90d': 'Last 90 days',
};

function rangeFor(r: DateRange): { from?: string; to?: string } {
  const today = istDayKey(new Date());
  switch (r) {
    case '7d':
      return { from: addDaysToKey(today, -6), to: today };
    case '90d':
      return { from: addDaysToKey(today, -89), to: today };
    case 'month':
      return monthRange(istMonthKey());
    case 'last_month':
      return monthRange(shiftMonth(istMonthKey(), -1));
    default:
      return {};
  }
}

type SheetKind = null | 'kind' | 'app' | 'date' | 'category' | 'status';

export function TransactionsScreen({ params }: ScreenProps<'Transactions'>) {
  const tr = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const { prefs } = usePrefs();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [direction, setDirection] = useState<'in' | 'out' | undefined>(
    params?.filter?.direction,
  );
  const [status, setStatus] = useState<TxnStatus | undefined>(
    params?.filter?.status,
  );
  const [kind, setKind] = useState<TxnKind | undefined>(params?.filter?.kind);
  const [app, setApp] = useState<AppSource | undefined>();
  const [range, setRange] = useState<DateRange>('all');
  const [category, setCategory] = useState<Category | null>(null);
  const [needsReview, setNeedsReview] = useState<boolean | undefined>(
    params?.filter?.needs_review,
  );
  const [limit, setLimit] = useState(50);
  const [sheet, setSheet] = useState<SheetKind>(null);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(h);
  }, [q]);

  const filters: TransactionFilters = useMemo(
    () => ({
      q: debounced || undefined,
      direction,
      status,
      kind,
      app_source: app,
      category_id: category?.id,
      needs_review: needsReview,
      ...rangeFor(range),
      limit,
      offset: 0,
    }),
    [
      debounced,
      direction,
      status,
      kind,
      app,
      category,
      needsReview,
      range,
      limit,
    ],
  );
  const query = useQuery(
    api => api.listTransactions(filters),
    [JSON.stringify(filters)],
  );
  const activeCount =
    [direction, status, kind, app, category, needsReview].filter(
      v => v !== undefined && v !== null,
    ).length + (range !== 'all' ? 1 : 0);

  const clearAll = () => {
    setDirection(undefined);
    setStatus(undefined);
    setKind(undefined);
    setApp(undefined);
    setRange('all');
    setCategory(null);
    setNeedsReview(undefined);
  };

  const sticky = (
    <View>
      <TextField
        value={q}
        onChangeText={setQ}
        placeholder={tr('tx.search')}
        left={
          <Icon
            name="search"
            size={16}
            color={colors.textMuted}
            style={styles.searchIcon}
          />
        }
        style={styles.search}
        testID="txn-search"
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chips}
        keyboardShouldPersistTaps="handled"
      >
        <Chip
          label="↑ Sent"
          selected={direction === 'out'}
          onPress={() => setDirection(direction === 'out' ? undefined : 'out')}
          accessibilityLabel="Only money sent"
        />
        <Chip
          label="↓ Received"
          selected={direction === 'in'}
          onPress={() => setDirection(direction === 'in' ? undefined : 'in')}
          accessibilityLabel="Only money received"
        />
        <Chip
          label={status ? STATUS_LABELS[status] : 'Status ▾'}
          selected={!!status}
          onPress={() => setSheet('status')}
        />
        <Chip
          label={kind ? KIND_LABELS[kind] : 'Kind ▾'}
          selected={!!kind}
          onPress={() => setSheet('kind')}
        />
        <Chip
          label={app ? APP_LABELS[app] : 'App ▾'}
          selected={!!app}
          onPress={() => setSheet('app')}
        />
        <Chip
          label={range !== 'all' ? DATE_LABELS[range] : 'Date ▾'}
          selected={range !== 'all'}
          onPress={() => setSheet('date')}
        />
        <Chip
          label={category ? category.name : 'Category ▾'}
          selected={!!category}
          onPress={() => setSheet('category')}
        />
        <Chip
          label="Needs review"
          selected={!!needsReview}
          onPress={() => setNeedsReview(needsReview ? undefined : true)}
        />
        {activeCount > 0 ? (
          <Chip label={`Clear (${activeCount})`} onPress={clearAll} />
        ) : null}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.flex}>
      <Screen
        title={tr('tx.title')}
        eyebrow={tr('tx.eyebrow')}
        sticky={sticky}
        refreshing={query.refreshing}
        onRefresh={query.refetch}
        right={
          <Button
            label="Review"
            size="sm"
            variant="outline"
            onPress={() => nav.push('Review')}
          />
        }
      >
        <QueryView query={query}>
          {page => {
            const items = page.items.filter(t => !hiddenIds.has(t.id));
            if (!items.length) {
              return activeCount || debounced ? (
                <EmptyState
                  icon="search"
                  title={tr('tx.noMatches')}
                  body="Try a different search or clear filters."
                  actionLabel="Clear filters"
                  onAction={() => {
                    clearAll();
                    setQ('');
                  }}
                />
              ) : (
                <EmptyState
                  title={tr('tx.none')}
                  body="Add one manually, allow payment capture, or import a bank CSV."
                  actionLabel="Import CSV"
                  onAction={() => nav.push('Import')}
                />
              );
            }
            return (
              <>
                {groupByDay(items).map(([day, list]) => {
                  const out = list
                    .filter(
                      t => t.direction === 'out' && t.status === 'success',
                    )
                    .reduce((s, t) => s + t.amount_paise, 0);
                  return (
                    <View key={day} style={styles.group}>
                      <View style={styles.dayHead}>
                        <Text style={[type.label, { color: colors.textMuted }]}>
                          {dayHeading(day)}
                        </Text>
                        {out > 0 && !prefs.privacyMode ? (
                          <Text
                            style={[type.caption, { color: colors.textFaint }]}
                          >
                            ↑ {formatPaise(out, { decimals: 'never' })} sent
                          </Text>
                        ) : null}
                      </View>
                      <Card padded={false} style={styles.card}>
                        {list.map(t => (
                          <TxnRow
                            key={t.id}
                            t={t}
                            onPress={() =>
                              nav.push('TransactionDetail', { id: t.id })
                            }
                          />
                        ))}
                      </Card>
                    </View>
                  );
                })}
                <Text
                  style={[
                    type.caption,
                    styles.count,
                    { color: colors.textFaint },
                  ]}
                >
                  Showing {items.length} of {page.total}
                </Text>
                {page.total > page.items.length ? (
                  <Button
                    label="Load more"
                    variant="outline"
                    onPress={() => setLimit(l => l + 50)}
                  />
                ) : null}
              </>
            );
          }}
        </QueryView>
      </Screen>
      <Fab onPress={() => nav.openAddPayment()} />

      <OptionSheet
        visible={sheet === 'status'}
        title={tr('tx.status')}
        options={(Object.keys(STATUS_LABELS) as TxnStatus[]).map(s => ({
          value: s,
          label: STATUS_LABELS[s],
        }))}
        value={status}
        onPick={v => {
          setStatus(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'kind'}
        title={tr('tx.kind')}
        options={ALL_KINDS.map(k => ({ value: k, label: KIND_LABELS[k] }))}
        value={kind}
        onPick={v => {
          setKind(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'app'}
        title={tr('tx.source')}
        options={(Object.keys(APP_LABELS) as AppSource[]).map(a => ({
          value: a,
          label: APP_LABELS[a],
        }))}
        value={app}
        onPick={v => {
          setApp(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'date'}
        title={tr('tx.dateRange')}
        options={(Object.keys(DATE_LABELS) as DateRange[])
          .filter(r => r !== 'all')
          .map(r => ({ value: r, label: DATE_LABELS[r] }))}
        value={range === 'all' ? undefined : range}
        onPick={v => {
          setRange(v ?? 'all');
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <CategoryPickerSheet
        visible={sheet === 'category'}
        allowNone
        onPick={c => {
          setCategory(c);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

export function OptionSheet<T extends string>({
  visible,
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { value: T; label: string; sub?: string }[];
  value: T | undefined;
  onPick: (v: T | undefined) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall={options.length > 7}
    >
      <ListRow
        title="Any"
        onPress={() => onPick(undefined)}
        right={
          value === undefined ? (
            <Icon name="check" size={16} color={colors.gold} />
          ) : undefined
        }
      />
      {options.map(o => (
        <ListRow
          key={o.value}
          title={o.label}
          subtitle={o.sub}
          onPress={() => onPick(o.value)}
          right={
            value === o.value ? (
              <Icon name="check" size={16} color={colors.gold} />
            ) : undefined
          }
          accessibilityLabel={`${o.label}${
            value === o.value ? ', selected' : ''
          }`}
        />
      ))}
    </Sheet>
  );
}

function groupByDay(items: Transaction[]): [string, Transaction[]][] {
  const map = new Map<string, Transaction[]>();
  items.forEach(t => {
    const k = istDayKey(t.occurred_at);
    const arr = map.get(k) ?? [];
    arr.push(t);
    map.set(k, arr);
  });
  return [...map.entries()];
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { marginBottom: spacing.sm },
  searchIcon: { marginRight: spacing.sm },
  chips: { marginBottom: spacing.sm, flexGrow: 0 },
  group: { marginBottom: spacing.md },
  dayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: spacing.sm,
  },
  card: { paddingHorizontal: spacing.lg },
  count: { textAlign: 'center', marginVertical: spacing.lg },
});
