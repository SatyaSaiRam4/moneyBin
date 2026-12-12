import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  Cadence,
  Recurring,
  RecurringType,
  RefundState,
  SafeToSpend,
} from '../../api/types';
import {
  AmountText,
  Badge,
  BarChart,
  BreakdownList,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  KeyValue,
  ListRow,
  LoadingSkeleton,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  SwitchRow,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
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
import {
  formatPaise,
  paiseToInput,
  parseRupeesToPaise,
} from '../../utils/money';
import { ConfirmSheet } from '../shared/Pickers';

// ---------------- Safe to spend ----------------

export function SafeToSpendScreen() {
  const api = useApi();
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

  const p = (s: string) => (s.trim() ? parseRupeesToPaise(s) : 0);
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

  return (
    <Screen back title="Safe to spend" eyebrow="A daily number you can trust">
      <Text style={[type.small, styles.mb, { color: colors.textMuted }]}>
        Enter today's numbers. Nothing here moves money; it only does the
        arithmetic honestly.
      </Text>
      <TextField
        label="Money available now"
        value={available}
        onChangeText={setAvailable}
        keyboardType="decimal-pad"
        prefix="₹"
        hint="Total across your bank accounts & wallets"
        error={vals.available === null ? 'Invalid amount' : null}
      />
      <TextField
        label="Essentials left this month"
        value={essentials}
        onChangeText={setEssentials}
        keyboardType="decimal-pad"
        prefix="₹"
        hint="Groceries, travel, medicines not yet bought"
        error={vals.essentials === null ? 'Invalid amount' : null}
      />
      <TextField
        label="Savings to set aside"
        value={savings}
        onChangeText={setSavings}
        keyboardType="decimal-pad"
        prefix="₹"
        error={vals.savings === null ? 'Invalid amount' : null}
      />
      <TextField
        label="Safety buffer"
        value={buffer}
        onChangeText={setBuffer}
        keyboardType="decimal-pad"
        prefix="₹"
        hint="For surprises"
        error={vals.buffer === null ? 'Invalid amount' : null}
      />
      <Button
        label="Calculate"
        onPress={calculate}
        loading={loading}
        disabled={invalid || !vals.available}
      />

      {error ? <ErrorState error={error} onRetry={calculate} compact /> : null}
      {result ? (
        <>
          <Card variant="gold" style={styles.mtL}>
            <Text style={[type.label, { color: colors.gold }]}>
              Safe to spend per day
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
            <Text style={[type.small, { color: colors.textMuted }]}>
              for the next {result.remaining_days} day
              {result.remaining_days === 1 ? '' : 's'} · estimated
            </Text>
            {result.safe_daily_paise === 0 ? (
              <Text
                style={[type.small, styles.mtSm, { color: colors.moneyOut }]}
              >
                Your commitments are larger than what's available. Consider
                lowering savings or buffer for this month.
              </Text>
            ) : null}
          </Card>
          <SectionHeader title="How we got here" />
          <Card>
            <KeyValue
              label="Available"
              value={formatPaise(result.available_paise)}
            />
            <KeyValue
              label="− Essentials"
              value={formatPaise(result.essentials_paise)}
            />
            <KeyValue
              label="− Bills & loans due this month"
              value={formatPaise(result.obligations_paise)}
            />
            <KeyValue
              label="− Savings"
              value={formatPaise(result.savings_paise)}
            />
            <KeyValue
              label="− Buffer"
              value={formatPaise(result.buffer_paise)}
            />
            <KeyValue
              label={`÷ ${result.remaining_days} days left`}
              value={formatPaise(result.safe_daily_paise)}
            />
          </Card>
          <SectionHeader title="Assumptions" />
          {result.assumptions.map(a => (
            <View key={a} style={styles.bullet}>
              <Text style={[type.small, { color: colors.gold }]}>• </Text>
              <Text
                style={[type.small, styles.flex, { color: colors.textMuted }]}
              >
                {a}
              </Text>
            </View>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

// ---------------- Recurring ----------------

export function RecurringScreen() {
  const list = useQuery(api => api.listRecurring(), []);
  const { colors } = useTheme();
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const mutate = useMutate();
  const today = istDayKey(new Date());
  return (
    <Screen
      back
      title="Upcoming bills"
      eyebrow="Recurring payments"
      refreshing={list.refreshing}
      onRefresh={list.refetch}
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
      <QueryView query={list}>
        {items =>
          items.length === 0 ? (
            <EmptyState
              title="No recurring bills"
              body="Add rent, EMIs and subscriptions so safe-to-spend can plan for them."
              actionLabel="Add bill"
              onAction={() => setEditing('new')}
            />
          ) : (
            <Card padded={false} style={styles.listCard}>
              {items.map((r, i) => {
                const soon = r.next_due <= addDaysToKey(today, 7);
                return (
                  <ListRow
                    key={r.id}
                    title={r.name}
                    subtitle={`${
                      r.active
                        ? `Due ${formatDayKey(r.next_due, true)}`
                        : 'Paused'
                    } · ${r.cadence}`}
                    right={
                      <View style={styles.right}>
                        <AmountText
                          paise={r.amount_paise}
                          size="sm"
                          muted={!r.active}
                        />
                        {r.active && soon ? (
                          <Badge label="Due soon" tone="warning" />
                        ) : null}
                      </View>
                    }
                    onPress={() => setEditing(r)}
                    onLongPress={() =>
                      mutate(
                        api => api.updateRecurring(r.id, { active: !r.active }),
                        { success: r.active ? 'Paused' : 'Resumed' },
                      )
                    }
                    divider={i < items.length - 1}
                  />
                );
              })}
            </Card>
          )
        }
      </QueryView>
      <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
        Tap to edit. Long-press to pause or resume.
      </Text>
      <RecurringSheet item={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

function RecurringSheet({
  item,
  onClose,
}: {
  item: Recurring | 'new' | null;
  onClose: () => void;
}) {
  const mutate = useMutate();
  const existing = item && item !== 'new' ? item : null;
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
    }
  }, [item, existing]);
  const a = parseRupeesToPaise(amount);
  const dueErr = due && !isDayKey(due) ? 'Use YYYY-MM-DD' : null;
  const startErr = start && !isDayKey(start) ? 'Use YYYY-MM-DD' : null;
  const tenureN = tenure ? parseInt(tenure, 10) : null;
  const tenureErr =
    tenure && (!tenureN || tenureN < 1 || tenureN > 600)
      ? '1–600 months'
      : null;
  const principalPaise = principal ? parseRupeesToPaise(principal) : null;
  return (
    <Sheet
      visible={!!item}
      onClose={onClose}
      title={existing ? 'Edit bill' : 'New recurring bill'}
    >
      <TextField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Netflix"
      />
      <SegmentedControl
        accessibilityLabel="Type of payment"
        options={[
          { value: 'bill', label: 'Bill' },
          { value: 'emi', label: 'EMI' },
          { value: 'card_bill', label: 'Card' },
          { value: 'subscription', label: 'Sub' },
        ]}
        value={rtype}
        onChange={setRtype}
      />
      <View style={styles.mtL} />
      <TextField
        label="Amount"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        prefix="₹"
      />
      <SegmentedControl
        options={[
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'yearly', label: 'Yearly' },
        ]}
        value={cadence}
        onChange={setCadence}
      />
      <TextField
        label="Next due"
        value={due}
        onChangeText={setDue}
        placeholder="YYYY-MM-DD"
        error={dueErr}
        style={styles.mtL}
        keyboardType="numbers-and-punctuation"
      />
      {rtype === 'emi' ? (
        <>
          <TextField
            label="Loan amount (optional)"
            value={principal}
            onChangeText={setPrincipal}
            keyboardType="decimal-pad"
            prefix="₹"
          />
          <TextField
            label="Tenure in months (optional)"
            value={tenure}
            onChangeText={setTenure}
            keyboardType="number-pad"
            error={tenureErr}
          />
          <TextField
            label="First EMI date (optional)"
            value={start}
            onChangeText={setStart}
            placeholder="YYYY-MM-DD"
            error={startErr}
            keyboardType="numbers-and-punctuation"
            hint="With tenure, we can show EMIs left and stop reminders after the last one"
          />
        </>
      ) : null}
      <SwitchRow title="Active" value={active} onValueChange={setActive} />
      <Button
        label={existing ? 'Save' : 'Add bill'}
        style={styles.mtL}
        disabled={
          !name.trim() ||
          !a ||
          a <= 0 ||
          !due ||
          !!dueErr ||
          !!startErr ||
          !!tenureErr
        }
        onPress={async () => {
          const body = {
            name: name.trim(),
            amount_paise: a!,
            cadence,
            next_due: due,
            active,
            type: rtype,
            principal_paise: rtype === 'emi' ? principalPaise || null : null,
            tenure_months: rtype === 'emi' ? tenureN : null,
            start_date: rtype === 'emi' && start ? start : null,
          };
          const r = await mutate(
            api =>
              existing
                ? api.updateRecurring(existing.id, body)
                : api.createRecurring(body),
            { success: 'Saved' },
          );
          if (r) {
            onClose();
          }
        }}
      />
      {existing ? (
        <Button
          label="Delete"
          variant="danger"
          style={styles.mtSm}
          onPress={() => setConfirmDel(true)}
        />
      ) : null}
      <ConfirmSheet
        visible={confirmDel}
        danger
        onClose={() => setConfirmDel(false)}
        title="Delete this bill?"
        body="Past payments stay in your records."
        confirmLabel="Delete"
        onConfirm={async () => {
          setConfirmDel(false);
          await mutate(api => api.deleteRecurring(existing!.id), {
            success: 'Deleted',
          });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ---------------- Refunds ----------------

const REFUND_LABEL: Record<RefundState, string> = {
  expected: 'Waiting',
  partial: 'Partly received',
  received: '✓ Received',
  lost: 'Lost',
};

export function RefundsScreen() {
  const refunds = useQuery(api => api.listRefunds(), []);
  const nav = useNav();
  const mutate = useMutate();
  const { colors } = useTheme();
  return (
    <Screen
      back
      title="Refunds"
      eyebrow="Money that should come back"
      refreshing={refunds.refreshing}
      onRefresh={refunds.refetch}
    >
      <QueryView query={refunds}>
        {list =>
          list.length === 0 ? (
            <EmptyState
              title="No refunds tracked"
              body={
                'Open any outgoing payment and choose "Expect a refund" to track it here.'
              }
            />
          ) : (
            <>
              {list.map(r => (
                <Card key={r.id} style={styles.mb}>
                  <View style={styles.rowBetween}>
                    <View style={styles.flex}>
                      <Text style={[type.body, { color: colors.text }]}>
                        {r.note || 'Refund'}
                      </Text>
                      <View style={styles.mtXs}>
                        <Badge
                          label={REFUND_LABEL[r.state]}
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
                  <View style={[styles.row, styles.mt]}>
                    {r.state !== 'received' ? (
                      <Button
                        label="Received"
                        size="sm"
                        style={styles.flex}
                        onPress={() =>
                          mutate(
                            api =>
                              api.updateRefund(r.id, { state: 'received' }),
                            { success: 'Marked received' },
                          )
                        }
                      />
                    ) : null}
                    {r.state === 'expected' ? (
                      <>
                        <View style={styles.gap} />
                        <Button
                          label="Partly"
                          size="sm"
                          variant="outline"
                          style={styles.flex}
                          onPress={() =>
                            mutate(
                              api =>
                                api.updateRefund(r.id, { state: 'partial' }),
                              { success: 'Marked partly received' },
                            )
                          }
                        />
                      </>
                    ) : null}
                    {r.state !== 'lost' && r.state !== 'received' ? (
                      <>
                        <View style={styles.gap} />
                        <Button
                          label="Lost"
                          size="sm"
                          variant="ghost"
                          onPress={() =>
                            mutate(
                              api => api.updateRefund(r.id, { state: 'lost' }),
                              { success: 'Marked lost' },
                            )
                          }
                        />
                      </>
                    ) : null}
                    <Button
                      label="Original"
                      size="sm"
                      variant="ghost"
                      onPress={() =>
                        nav.push('TransactionDetail', {
                          id: r.original_transaction_id,
                        })
                      }
                    />
                  </View>
                </Card>
              ))}
            </>
          )
        }
      </QueryView>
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
      title="Reports"
      eyebrow="Where it went"
      refreshing={byCategory.refreshing}
      onRefresh={() => {
        byCategory.refetch();
        byMerchant.refetch();
        trend.refetch();
      }}
    >
      <SegmentedControl
        options={[
          { value: 'day', label: 'Day' },
          { value: 'week', label: 'Week' },
          { value: 'month', label: 'Month' },
          { value: 'year', label: 'Year' },
        ]}
        value={period}
        onChange={v => {
          setPeriod(v);
          setAnchor(today);
        }}
        accessibilityLabel="Report period"
      />
      <View style={styles.periodNav}>
        <Pressable
          onPress={() => setAnchor(a => shiftAnchor(period, a, -1))}
          accessibilityRole="button"
          accessibilityLabel="Previous period"
          style={styles.navBtn}
        >
          <Icon name="chevronLeft" size={16} color={colors.text} />
        </Pressable>
        <Text style={[type.heading, { color: colors.text }]}>
          {range.label}
        </Text>
        <Pressable
          onPress={() => !atEnd && setAnchor(a => shiftAnchor(period, a, 1))}
          accessibilityRole="button"
          accessibilityLabel="Next period"
          accessibilityState={{ disabled: atEnd }}
          style={[styles.navBtn, atEnd && styles.disabled]}
        >
          <Icon name="chevronRight" size={16} color={colors.text} />
        </Pressable>
      </View>

      <QueryView query={byCategory} skeleton={<LoadingSkeleton rows={4} />}>
        {rep => (
          <>
            <Card variant="gold">
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[type.label, { color: colors.textMuted }]}>
                    Spent
                  </Text>
                  <AmountText
                    paise={rep.expense_paise}
                    direction="out"
                    size="large"
                    decimals="never"
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={[type.label, { color: colors.textMuted }]}>
                    Income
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
                style={[type.caption, styles.mtSm, { color: colors.textFaint }]}
              >
                Confirmed only · loans, repayments & self-transfers excluded
              </Text>
            </Card>
            {trendData.length ? (
              <>
                <SectionHeader title="Trend" />
                <Card>
                  <BarChart
                    data={trendData}
                    highlightKey={period === 'year' ? today.slice(0, 7) : today}
                    labelEvery={period === 'month' ? 5 : 1}
                  />
                </Card>
              </>
            ) : null}
            <SectionHeader title="By category" />
            <Card>
              {rep.rows.length ? (
                <BreakdownList
                  rows={rep.rows.map(r => ({
                    key: r.key,
                    label: r.label,
                    value: r.total_paise,
                    sub: `${r.count} payment${r.count === 1 ? '' : 's'}`,
                  }))}
                  limit={12}
                />
              ) : (
                <EmptyState compact title="No spending in this period" />
              )}
            </Card>
          </>
        )}
      </QueryView>
      <SectionHeader title="By merchant / person" />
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
              sub: `${r.count} payment${r.count === 1 ? '' : 's'}`,
            }))}
            limit={10}
          />
        ) : (
          <EmptyState compact title="Nothing to show" />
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
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.3 },
});
