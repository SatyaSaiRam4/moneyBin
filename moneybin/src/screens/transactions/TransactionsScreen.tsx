import { showAccountChip } from '../../utils/accountChip';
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
  BigActionButton,
  Button,
  Card,
  Chip,
  Fab,
  Icon,
  ListRow,
  PlainEmptyState,
  QueryView,
  Screen,
  Sheet,
  SwitchRow,
  TextField,
  TxnRow,
} from '../../components';
import type { StringKey } from '../../i18n';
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
import { APP_LABELS, ALL_KINDS, STATUS_LABELS } from '../../utils/labels';
import { formatPaise } from '../../utils/money';
import { useMoneyText } from '../insights/widgets';
import { CategoryPickerSheet } from '../shared/Pickers';
import { applyLocalFilters, paymentTotals } from './paymentFilters';

type DateRange = 'all' | '7d' | 'month' | 'last_month' | '90d';
const DATE_KEYS: Record<DateRange, StringKey> = {
  all: 'tx.date.all',
  '7d': 'tx.date.7d',
  month: 'tx.date.month',
  last_month: 'tx.date.lastMonth',
  '90d': 'tx.date.90d',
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

/** Bank / cash / other get translated; app names (PhonePe, GPay, Paytm) stay as they are. */
export function useAppLabel() {
  const tr = useT();
  return (a: AppSource) =>
    a === 'bank' || a === 'cash' || a === 'other'
      ? tr(`tx.app.${a}`)
      : APP_LABELS[a];
}

type SheetKind =
  | null
  | 'filters'
  | 'kind'
  | 'app'
  | 'date'
  | 'category'
  | 'status'
  | 'account';

/**
 * Payments list: search, two everyday filters (money out / money in) and "When", with the rest
 * behind "More filters". Grouped by day with what was spent that day.
 */
export function TransactionsScreen({ params }: ScreenProps<'Transactions'>) {
  const tr = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const { hiddenIds } = useData();
  const { prefs } = usePrefs();
  const appLabel = useAppLabel();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [direction, setDirection] = useState<'in' | 'out' | undefined>(
    params?.filter?.direction,
  );
  const [status, setStatus] = useState<TxnStatus | undefined>(
    params?.filter?.status,
  );
  const [kind, setKind] = useState<TxnKind | undefined>(params?.filter?.kind);
  const [app, setApp] = useState<AppSource | undefined>(
    params?.filter?.app_source,
  );
  const [range, setRange] = useState<DateRange>('all');
  const [category, setCategory] = useState<Category | null>(null);
  const [needsReview, setNeedsReview] = useState<boolean | undefined>(
    params?.filter?.needs_review,
  );
  const [accountId, setAccountId] = useState<string | undefined>(
    params?.filter?.account_id === 'cash' ? 'none' : params?.filter?.account_id,
  );
  // Set by a tapped Reports row: an exact date range and one person / category. "Clear" removes them.
  const [fixed, setFixed] = useState<{
    from?: string;
    to?: string;
    person_id?: string;
    category_id?: string;
  }>({
    from: params?.filter?.from,
    to: params?.filter?.to,
    person_id: params?.filter?.person_id,
    category_id: params?.filter?.category_id,
  });
  const [limit, setLimit] = useState(50);
  const money = useMoneyText();
  const accounts = useQuery(api => api.listAccounts(), []);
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
      category_id: category?.id ?? fixed.category_id,
      person_id: fixed.person_id,
      needs_review: needsReview,
      ...(range !== 'all'
        ? rangeFor(range)
        : { from: fixed.from, to: fixed.to }),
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
      fixed,
      limit,
    ],
  );
  const query = useQuery(
    api => api.listTransactions(filters),
    [JSON.stringify(filters)],
  );
  const activeCount =
    [direction, status, kind, app, category, needsReview, accountId].filter(
      v => v !== undefined && v !== null,
    ).length +
    (range !== 'all' || fixed.from || fixed.to ? 1 : 0) +
    (fixed.person_id ? 1 : 0) +
    (fixed.category_id && !category ? 1 : 0);
  // filters that live in the "More filters" sheet
  const moreCount = [status, kind, app, category, accountId].filter(
    v => v !== undefined && v !== null,
  ).length;

  const clearAll = () => {
    setFixed({});
    setDirection(undefined);
    setStatus(undefined);
    setKind(undefined);
    setApp(undefined);
    setRange('all');
    setCategory(null);
    setNeedsReview(undefined);
    setAccountId(undefined);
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
            size={18}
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
        contentContainerStyle={styles.chips}
        testID="txn-chips"
      >
        <Chip
          label={`↓ ${tr('up.pay.got')}`}
          selected={direction === 'in'}
          onPress={() => setDirection(direction === 'in' ? undefined : 'in')}
          accessibilityLabel={tr('tx.filter.inA11y')}
        />
        <Chip
          label={`↑ ${tr('up.pay.paid')}`}
          selected={direction === 'out'}
          onPress={() => setDirection(direction === 'out' ? undefined : 'out')}
          accessibilityLabel={tr('tx.filter.outA11y')}
        />
        <Chip
          label={
            range !== 'all' ? tr(DATE_KEYS[range]) : `${tr('tx.filter.when')} ▾`
          }
          selected={range !== 'all'}
          onPress={() => setSheet('date')}
        />
        <Chip
          label={tr('up.pay.needs')}
          selected={!!needsReview}
          onPress={() => setNeedsReview(needsReview ? undefined : true)}
        />
        <Chip
          label={
            moreCount
              ? tr('up.pay.filtersN', { n: moreCount })
              : `${tr('up.pay.filters')} ▾`
          }
          selected={moreCount > 0}
          onPress={() => setSheet('filters')}
          accessibilityLabel={tr('tx.filter.moreA11y')}
        />
        {activeCount > 0 ? (
          <Chip
            label={`✕ ${tr('tx.filter.clear', { n: activeCount })}`}
            onPress={clearAll}
          />
        ) : null}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.flex}>
      <Screen
        title={tr('tx.title')}
        subtitle={tr('tx.sub')}
        guide={{
          key: 'transactions',
          steps: [
            { glyph: '🔍', text: tr('tx.guide.1') },
            { glyph: '👆', text: tr('tx.guide.2') },
            { glyph: '＋', text: tr('tx.guide.3') },
          ],
        }}
        sticky={sticky}
        fabSpace
        refreshing={query.refreshing}
        onRefresh={query.refetch}
        right={
          <Button
            label={`✓ ${tr('tx.check')}`}
            size="sm"
            variant="outline"
            onPress={() => nav.push('Review')}
            accessibilityHint={tr('tx.checkHint')}
            testID="tx-review"
          />
        }
      >
        <QueryView query={query}>
          {page => {
            const items = applyLocalFilters(page.items, {
              accountId,
              hiddenIds,
            });
            const totals = paymentTotals(items);
            if (!items.length) {
              return activeCount || debounced ? (
                <PlainEmptyState
                  glyph="🔍"
                  title={tr('tx.noMatches')}
                  body={tr('tx.noMatchesBody')}
                  actionLabel={tr('tx.clearFilters')}
                  actionGlyph="✕"
                  onAction={() => {
                    clearAll();
                    setQ('');
                  }}
                />
              ) : (
                <PlainEmptyState
                  glyph="🧾"
                  title={tr('tx.none')}
                  body={tr('tx.noneBody')}
                  actionLabel={tr('home.addPayment')}
                  actionGlyph="＋"
                  onAction={() => nav.openAddPayment()}
                  secondaryLabel={tr('tx.importCsv')}
                  secondaryGlyph="📄"
                  onSecondary={() => nav.push('Import')}
                />
              );
            }
            return (
              <>
                <Text
                  style={[
                    type.bodyStrong,
                    styles.totals,
                    { color: colors.text },
                  ]}
                  testID="txn-totals"
                  accessibilityRole="header"
                >
                  {tr('up.pay.totals', {
                    a: money(totals.paid),
                    b: money(totals.got),
                  })}
                </Text>
                {groupByDay(items).map(([day, list]) => {
                  const out = list
                    .filter(
                      t => t.direction === 'out' && t.status === 'success',
                    )
                    .reduce((s, t) => s + t.amount_paise, 0);
                  return (
                    <View key={day} style={styles.group}>
                      <View style={styles.dayHead}>
                        <Text
                          style={[type.bodyStrong, { color: colors.text }]}
                          accessibilityRole="header"
                        >
                          {dayHeading(day)}
                        </Text>
                        {out > 0 && !prefs.privacyMode ? (
                          <Text
                            style={[type.small, { color: colors.textMuted }]}
                          >
                            {tr('tx.daySpent', {
                              amount: formatPaise(out, { decimals: 'never' }),
                            })}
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
                    type.small,
                    styles.count,
                    { color: colors.textMuted },
                  ]}
                >
                  {tr('tx.showing', { n: items.length, total: page.total })}
                </Text>
                {page.total > page.items.length ? (
                  <BigActionButton
                    label={tr('tx.loadMore')}
                    glyph="⬇"
                    variant="secondary"
                    onPress={() => setLimit(l => l + 50)}
                    testID="tx-load-more"
                  />
                ) : null}
              </>
            );
          }}
        </QueryView>
      </Screen>
      <Fab onPress={() => nav.openAddPayment()} label={tr('home.addPayment')} />

      <Sheet
        visible={sheet === 'filters'}
        title={tr('tx.filter.moreTitle')}
        subtitle={tr('tx.filter.moreSub')}
        onClose={() => setSheet(null)}
      >
        {showAccountChip(accounts.data) ? (
          <ListRow
            title={
              accountId
                ? accountId === 'none'
                  ? tr('tx.app.cash')
                  : (accounts.data ?? []).find(a => a.id === accountId)
                      ?.label ?? tr('tx.any')
                : tr('tx.any')
            }
            subtitle={tr('up.pay.account')}
            chevron
            onPress={() => setSheet('account')}
          />
        ) : null}
        <ListRow
          title={status ? tr(`ui.status.${status}`) : tr('tx.any')}
          subtitle={tr('tx.status')}
          chevron
          onPress={() => setSheet('status')}
        />
        <ListRow
          title={kind ? tr(`ui.kind.${kind}`) : tr('tx.any')}
          subtitle={tr('tx.kind')}
          chevron
          onPress={() => setSheet('kind')}
        />
        <ListRow
          title={app ? appLabel(app) : tr('tx.any')}
          subtitle={tr('tx.source')}
          chevron
          onPress={() => setSheet('app')}
        />
        <ListRow
          title={category ? category.name : tr('tx.any')}
          subtitle={tr('tx.category')}
          chevron
          onPress={() => setSheet('category')}
        />
        <SwitchRow
          title={tr('tx.filter.review')}
          subtitle={tr('tx.filter.reviewSub')}
          value={!!needsReview}
          onValueChange={v => setNeedsReview(v ? true : undefined)}
        />
        <BigActionButton
          label={tr('tx.filter.show')}
          glyph="✓"
          onPress={() => setSheet(null)}
          style={styles.sheetNote}
        />
      </Sheet>

      <OptionSheet
        visible={sheet === 'account'}
        title={tr('up.pay.account')}
        options={(accounts.data ?? []).map(a => ({
          value: a.id,
          label: a.label,
        }))}
        value={accountId}
        onPick={v => {
          setAccountId(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'status'}
        title={tr('tx.status')}
        options={(Object.keys(STATUS_LABELS) as TxnStatus[]).map(s => ({
          value: s,
          label: tr(`ui.status.${s}`),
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
        options={ALL_KINDS.map(k => ({ value: k, label: tr(`ui.kind.${k}`) }))}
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
          label: appLabel(a),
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
        options={(Object.keys(DATE_KEYS) as DateRange[])
          .filter(r => r !== 'all')
          .map(r => ({ value: r, label: tr(DATE_KEYS[r]) }))}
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

/** Pick one value (or "Any"). Used by filters here, the payment detail and the import screen. */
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
  const tr = useT();
  return (
    <Sheet
      visible={visible}
      title={title}
      onClose={onClose}
      tall={options.length > 7}
    >
      <ListRow
        title={tr('tx.any')}
        onPress={() => onPick(undefined)}
        right={
          value === undefined ? (
            <Icon name="check" size={18} color={colors.gold} />
          ) : undefined
        }
        accessibilityLabel={`${tr('tx.any')}${
          value === undefined ? `, ${tr('onb.selected')}` : ''
        }`}
      />
      {options.map(o => (
        <ListRow
          key={o.value}
          title={o.label}
          subtitle={o.sub}
          onPress={() => onPick(o.value)}
          right={
            value === o.value ? (
              <Icon name="check" size={18} color={colors.gold} />
            ) : undefined
          }
          accessibilityLabel={`${o.label}${
            value === o.value ? `, ${tr('onb.selected')}` : ''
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
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: spacing.xs,
  },
  totals: { marginBottom: spacing.sm },
  group: { marginBottom: spacing.md },
  dayHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginVertical: spacing.sm,
  },
  card: { paddingHorizontal: spacing.lg },
  count: { textAlign: 'center', marginVertical: spacing.lg },
  sheetNote: { marginTop: spacing.lg },
});
