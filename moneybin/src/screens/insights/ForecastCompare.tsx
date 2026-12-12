/**
 * D07 cash-flow forecast, D14 compare periods, D18 annual summary.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CompareRow, ForecastDay, PeriodType } from '../../api/types';
import {
  AmountText,
  Badge,
  BarChart,
  BreakdownList,
  Button,
  Card,
  EmptyState,
  Icon,
  InfoNote,
  KeyValue,
  ListRow,
  ProgressBar,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
  TextField,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';
import {
  addDaysToKey,
  formatDayKey,
  istDayKey,
  istMonthKey,
  monthLabel,
  shiftMonth,
} from '../../utils/date';
import { formatPaise, parseRupeesToPaise } from '../../utils/money';
import { AssumptionsCard, useMaskedText } from './widgets';

// =====================================================================
// D07 Forecast
// =====================================================================
export function ForecastScreen() {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const settings = useQuery(api => api.getPlanningSettings(), []);
  const [periodType, setPeriodType] = useState<PeriodType | null>(null);
  const [availableText, setAvailableText] = useState('');
  const [available, setAvailable] = useState<number | undefined>(undefined);
  const effective: PeriodType =
    periodType ?? settings.data?.period_type ?? 'month';
  const q = useQuery(
    api =>
      api.getForecast({
        available_paise: available,
        period: effective,
      }),
    [available, effective],
  );
  const parsed = parseRupeesToPaise(availableText);
  const canCycle = !!settings.data?.salary_day;

  return (
    <Screen
      back
      title="Cash-flow forecast"
      eyebrow="Estimate · how long your money lasts"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <SegmentedControl
        accessibilityLabel="Forecast period"
        options={[
          { value: 'month', label: 'This month' },
          { value: 'salary_cycle', label: 'Salary cycle' },
        ]}
        value={effective}
        onChange={v => {
          if (v === 'salary_cycle' && !canCycle) {
            nav.push('PlanningSettings');
            return;
          }
          setPeriodType(v);
        }}
      />
      {!canCycle && settings.data ? (
        <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
          Set your salary day in Planning settings to forecast to your next
          salary.
        </Text>
      ) : null}

      <View style={[styles.inputRow, styles.mtL]}>
        <TextField
          label="Money available now (optional)"
          value={availableText}
          onChangeText={setAvailableText}
          keyboardType="decimal-pad"
          prefix="₹"
          placeholder="Uses your account balances"
          style={styles.flex}
          hint="Leave empty to use your accounts"
        />
        <Button
          label={available === undefined ? 'Apply' : 'Update'}
          size="sm"
          variant="outline"
          style={styles.applyBtn}
          disabled={availableText.trim() !== '' && parsed === null}
          onPress={() =>
            setAvailable(
              availableText.trim() === '' ? undefined : parsed ?? undefined,
            )
          }
        />
      </View>

      <QueryView query={q}>
        {f => (
          <>
            {f.needs_balance ? (
              <InfoNote
                tone="warning"
                text="We don't know your balance yet. Enter the money available now, or add accounts with balances, for a useful forecast."
              />
            ) : null}
            <Card
              variant="gold"
              style={styles.mtSm}
              accessibilityLabel={
                f.lasts_period
                  ? 'Estimate: your money lasts this period'
                  : `Estimate: money may run out around ${formatDayKey(
                      f.runout_date!,
                    )}`
              }
            >
              <View style={styles.rowBetween}>
                <Text style={[type.label, { color: colors.gold }]}>
                  {f.period_type === 'salary_cycle'
                    ? 'Until next salary'
                    : 'Until month end'}{' '}
                  · {formatDayKey(addDaysToKey(f.period.to, -1))}
                </Text>
                <Badge label="Estimate" tone="gold" />
              </View>
              <Text
                style={[
                  type.title,
                  styles.mtSm,
                  { color: f.lasts_period ? colors.text : colors.moneyOut },
                ]}
              >
                {f.lasts_period
                  ? 'Lasts the cycle'
                  : `Runs out around ${formatDayKey(f.runout_date!)}`}
              </Text>
              <View style={[styles.rowBetween, styles.mtL]}>
                <View>
                  <Text style={styles.label}>Projected end balance</Text>
                  <AmountText
                    paise={f.ending_balance_paise}
                    size="large"
                    color={
                      f.ending_balance_paise < 0 ? colors.moneyOut : colors.text
                    }
                    decimals="never"
                  />
                </View>
                <View style={styles.alignEnd}>
                  <Text style={styles.label}>Lowest point</Text>
                  <AmountText
                    paise={f.lowest_balance_paise}
                    size="md"
                    color={
                      f.lowest_balance_paise < 0
                        ? colors.moneyOut
                        : colors.textMuted
                    }
                    decimals="never"
                  />
                </View>
              </View>
            </Card>

            <SectionHeader title="Projected balance" />
            <Card>
              <BalanceBars days={f.days} runout={f.runout_date} />
            </Card>

            <SectionHeader title="Inputs" />
            <Card padded={false} style={styles.listCard}>
              <KeyValue label="Starting balance">
                <AmountText paise={f.starting_balance_paise} size="md" />
              </KeyValue>
              <KeyValue label="Average everyday spend (last 60 days)">
                <AmountText
                  paise={f.avg_daily_spend_paise}
                  size="md"
                  decimals="never"
                />
              </KeyValue>
              <KeyValue label="Bills, EMIs & dues before the end">
                <AmountText
                  paise={f.scheduled_out_paise}
                  size="md"
                  direction="out"
                  decimals="never"
                />
              </KeyValue>
            </Card>

            {f.scheduled.length ? (
              <>
                <SectionHeader
                  title="Scheduled"
                  actionLabel="All dues"
                  onAction={() => nav.push('UpcomingDues')}
                />
                <Card padded={false} style={styles.listCard}>
                  {f.scheduled.map((s, i) => (
                    <ListRow
                      key={`${s.name}-${s.date}`}
                      title={s.name}
                      subtitle={formatDayKey(s.date)}
                      right={
                        <AmountText
                          paise={Math.abs(s.amount_paise)}
                          direction="out"
                          size="sm"
                          decimals="never"
                        />
                      }
                      divider={i < f.scheduled.length - 1}
                    />
                  ))}
                </Card>
              </>
            ) : null}
            <AssumptionsCard items={f.assumptions} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function BalanceBars({
  days,
  runout,
}: {
  days: ForecastDay[];
  runout: string | null;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  if (!days.length) {
    return <Text style={{ color: colors.textMuted }}>No days left.</Text>;
  }
  const max = Math.max(1, ...days.map(d => Math.abs(d.balance_paise)));
  const H = 110;
  return (
    <View
      accessible
      accessibilityLabel={`Projected balance from ${formatDayKey(
        days[0].date,
      )} to ${formatDayKey(days[days.length - 1].date)}${
        runout ? `, below zero from ${formatDayKey(runout)}` : ''
      }`}
    >
      <View style={[styles.bars, { height: H }]}>
        {days.map(d => {
          const h = Math.max(2, (Math.abs(d.balance_paise) / max) * (H / 2));
          const neg = d.balance_paise < 0;
          return (
            <View key={d.date} style={styles.barCol}>
              <View style={styles.barHalf}>
                {!neg ? (
                  <View
                    style={[
                      styles.bar,
                      {
                        height: h,
                        backgroundColor: d.labels.length
                          ? colors.warning
                          : colors.gold,
                      },
                    ]}
                  />
                ) : null}
              </View>
              <View style={[styles.zero, { backgroundColor: colors.border }]} />
              <View style={[styles.barHalf, styles.barHalfNeg]}>
                {neg ? (
                  <View
                    style={[
                      styles.bar,
                      { height: h, backgroundColor: colors.moneyOut },
                    ]}
                  />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      <View style={[styles.rowBetween, styles.mtSm]}>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {formatDayKey(days[0].date)}
        </Text>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {prefs.privacyMode ? 'Amounts hidden' : `Peak ${formatPaise(max)}`}
        </Text>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {formatDayKey(days[days.length - 1].date)}
        </Text>
      </View>
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        Amber bars are days with a bill or EMI due; red is below zero.
      </Text>
    </View>
  );
}

// =====================================================================
// D14 Compare periods
// =====================================================================
export function CompareScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const settings = useQuery(api => api.getPlanningSettings(), []);
  const [mode, setMode] = useState<'month' | 'salary_cycle'>('month');
  const [month, setMonth] = useState(istMonthKey());
  const q = useQuery(
    api =>
      api.comparePeriods(
        mode === 'month' ? { period: 'month', month } : { period: mode },
      ),
    [mode, month],
  );
  const thisMonth = istMonthKey();
  return (
    <Screen
      back
      title="Compare periods"
      eyebrow="What changed, in plain words"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <SegmentedControl
        accessibilityLabel="Period type"
        options={[
          { value: 'month', label: 'Month' },
          { value: 'salary_cycle', label: 'Salary cycle' },
        ]}
        value={mode}
        onChange={v => setMode(v)}
      />
      {mode === 'salary_cycle' && settings.data && !settings.data.salary_day ? (
        <InfoNote
          tone="warning"
          text="Set your salary day in Planning settings to compare salary cycles."
        />
      ) : null}
      {mode === 'month' ? (
        <View style={[styles.monthNav, styles.mtSm]}>
          <NavArrow
            dir="left"
            label="Previous month"
            onPress={() => setMonth(m => shiftMonth(m, -1))}
          />
          <Text style={[type.heading, { color: colors.text }]}>
            {monthLabel(month)}
          </Text>
          <NavArrow
            dir="right"
            label="Next month"
            disabled={month >= thisMonth}
            onPress={() => setMonth(m => shiftMonth(m, 1))}
          />
        </View>
      ) : null}
      <QueryView query={q}>
        {c => (
          <>
            <Card variant="gold" style={styles.mtSm}>
              <Text style={[type.label, { color: colors.gold }]}>
                Spent · {formatDayKey(c.current.from)} –{' '}
                {formatDayKey(addDaysToKey(c.current.to, -1))}
              </Text>
              <AmountText
                paise={c.current.expense_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={colors.text}
              />
              <View style={[styles.row, styles.mtSm]}>
                <Text style={[type.small, { color: colors.textMuted }]}>
                  Previous{' '}
                </Text>
                <AmountText
                  paise={c.previous.expense_paise}
                  size="sm"
                  muted
                  decimals="never"
                />
                {c.expense_change_percent !== null ? (
                  <View style={styles.mlSm}>
                    <Badge
                      label={`${
                        c.expense_change_paise >= 0 ? '↑ +' : '↓ −'
                      }${Math.abs(Math.round(c.expense_change_percent))}%`}
                      tone={c.expense_change_paise > 0 ? 'out' : 'in'}
                      accessibilityLabel={`${
                        c.expense_change_paise > 0 ? 'Up' : 'Down'
                      } ${Math.abs(
                        Math.round(c.expense_change_percent),
                      )} percent`}
                    />
                  </View>
                ) : null}
              </View>
              {c.in_progress ? (
                <Text
                  style={[
                    type.caption,
                    styles.mtSm,
                    { color: colors.textFaint },
                  ]}
                >
                  This period is still running.
                </Text>
              ) : null}
            </Card>

            <SectionHeader title="In plain words" />
            <Card>
              {c.sentences.map((s, i) => (
                <Text
                  key={i}
                  style={[
                    i === 0 ? type.bodyStrong : type.body,
                    i > 0 && styles.mtSm,
                    { color: i === 0 ? colors.text : colors.textMuted },
                  ]}
                >
                  {mask(s)}
                </Text>
              ))}
            </Card>

            <SectionHeader title="By category" />
            {c.rows.length === 0 ? (
              <EmptyState
                compact
                title="Nothing to compare"
                body="No spending recorded in either period."
              />
            ) : (
              <Card>
                {c.rows.map((r, i) => (
                  <CompareRowView key={r.name + i} r={r} first={i === 0} />
                ))}
              </Card>
            )}
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function CompareRowView({ r, first }: { r: CompareRow; first: boolean }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const max = Math.max(r.current_paise, r.previous_paise, 1);
  const up = r.change_paise > 0;
  return (
    <View style={!first && styles.mtL}>
      <View style={styles.rowBetween}>
        <Text style={[type.small, { color: colors.text }]}>{r.name}</Text>
        <Text
          style={[
            type.caption,
            { color: up ? colors.moneyOut : colors.moneyIn },
          ]}
        >
          {r.change_percent === null
            ? 'new'
            : `${up ? '↑ +' : '↓ −'}${Math.abs(Math.round(r.change_percent))}%`}
        </Text>
      </View>
      <View style={styles.mtXs}>
        <ProgressBar
          progress={r.current_paise / max}
          color={colors.gold}
          accessibilityLabel={`${r.name} this period`}
        />
      </View>
      <View style={styles.mtXs}>
        <ProgressBar
          progress={r.previous_paise / max}
          color={colors.textFaint}
          height={4}
          accessibilityLabel={`${r.name} previous period`}
        />
      </View>
      <View style={[styles.rowBetween, styles.mtXs]}>
        <AmountText paise={r.current_paise} size="sm" decimals="never" />
        <View style={styles.row}>
          <Text style={[type.caption, { color: colors.textFaint }]}>was </Text>
          <AmountText
            paise={r.previous_paise}
            size="sm"
            muted
            decimals="never"
          />
        </View>
      </View>
      {r.top_merchant ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          Mainly {r.top_merchant}
        </Text>
      ) : null}
    </View>
  );
}

function NavArrow({
  dir,
  label,
  onPress,
  disabled,
}: {
  dir: 'left' | 'right';
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.arrow, disabled && styles.disabled]}
    >
      <Icon
        name={dir === 'left' ? 'chevronLeft' : 'chevronRight'}
        size={18}
        color={colors.gold}
      />
    </Pressable>
  );
}

// =====================================================================
// D18 Annual summary
// =====================================================================
const MONTH_SHORT = [
  'J',
  'F',
  'M',
  'A',
  'M',
  'J',
  'J',
  'A',
  'S',
  'O',
  'N',
  'D',
];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function AnnualSummaryScreen() {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const thisYear = Number(istDayKey(new Date()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const q = useQuery(api => api.getAnnualSummary(year), [year]);
  return (
    <Screen
      back
      title={`${year} in review`}
      eyebrow="Your year, honestly counted"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <View style={styles.monthNav}>
        <NavArrow
          dir="left"
          label="Previous year"
          onPress={() => setYear(y => y - 1)}
        />
        <Text style={[type.heading, { color: colors.text }]}>{year}</Text>
        <NavArrow
          dir="right"
          label="Next year"
          disabled={year >= thisYear}
          onPress={() => setYear(y => y + 1)}
        />
      </View>
      <QueryView query={q}>
        {a =>
          a.transaction_count === 0 ? (
            <EmptyState
              icon="plan"
              title={`Nothing recorded in ${year}`}
              body="Import a bank statement to see your year in review."
              actionLabel="Import CSV"
              onAction={() => nav.push('Import')}
            />
          ) : (
            <>
              <Card variant="gold" style={styles.mtSm}>
                <Text style={[type.label, { color: colors.gold }]}>
                  Savings rate
                </Text>
                <Text
                  style={[type.display, { color: colors.text }]}
                  accessibilityLabel={
                    a.savings_rate === null
                      ? 'Savings rate not available'
                      : `Savings rate ${Math.round(a.savings_rate)} percent`
                  }
                >
                  {a.savings_rate === null
                    ? '—'
                    : `${Math.round(a.savings_rate)}%`}
                </Text>
                <View style={[styles.rowBetween, styles.mtL]}>
                  <View>
                    <Text style={styles.label}>Came in</Text>
                    <AmountText
                      paise={a.income_paise}
                      direction="in"
                      decimals="never"
                    />
                  </View>
                  <View>
                    <Text style={styles.label}>Spent</Text>
                    <AmountText
                      paise={a.expense_paise}
                      direction="out"
                      decimals="never"
                    />
                  </View>
                  <View style={styles.alignEnd}>
                    <Text style={styles.label}>Kept</Text>
                    <AmountText
                      paise={a.savings_paise}
                      decimals="never"
                      color={
                        a.savings_paise < 0 ? colors.moneyOut : colors.text
                      }
                    />
                  </View>
                </View>
              </Card>

              <SectionHeader title="Highlights" />
              <Card>
                {a.highlights.map((h, i) => (
                  <View key={i} style={[styles.quoteRow, i > 0 && styles.mtL]}>
                    <View
                      style={[
                        styles.quoteRule,
                        { backgroundColor: colors.gold },
                      ]}
                    />
                    <Text style={[styles.quote, { color: colors.text }]}>
                      {mask(h)}
                    </Text>
                  </View>
                ))}
              </Card>

              <SectionHeader title="Month by month" />
              <Card>
                <BarChart
                  data={a.months.map((m, i) => ({
                    key: m.month,
                    label: MONTH_SHORT[i],
                    value: m.expense_paise,
                  }))}
                  highlightKey={a.biggest_month?.month}
                  labelEvery={1}
                />
                {a.biggest_month ? (
                  <View style={[styles.rowBetween, styles.mtL]}>
                    <Text style={[type.small, { color: colors.textMuted }]}>
                      Biggest month ·{' '}
                      {MONTH_LONG[Number(a.biggest_month.month.slice(5)) - 1]}
                    </Text>
                    <AmountText
                      paise={a.biggest_month.expense_paise}
                      size="sm"
                      decimals="never"
                    />
                  </View>
                ) : null}
                {a.lowest_month ? (
                  <View style={[styles.rowBetween, styles.mtSm]}>
                    <Text style={[type.small, { color: colors.textMuted }]}>
                      Lightest month ·{' '}
                      {MONTH_LONG[Number(a.lowest_month.month.slice(5)) - 1]}
                    </Text>
                    <AmountText
                      paise={a.lowest_month.expense_paise}
                      size="sm"
                      decimals="never"
                    />
                  </View>
                ) : null}
              </Card>

              {a.top_categories.length ? (
                <>
                  <SectionHeader title="Top categories" />
                  <Card>
                    <BreakdownList
                      rows={a.top_categories.map(c => ({
                        key: c.name,
                        label: c.name,
                        value: c.total_paise,
                        sub: `${c.count} payment${c.count === 1 ? '' : 's'}`,
                      }))}
                    />
                  </Card>
                </>
              ) : null}

              {a.top_merchants.length ? (
                <>
                  <SectionHeader title="Where you spent most" />
                  <Card>
                    <BreakdownList
                      rows={a.top_merchants.map(c => ({
                        key: c.name,
                        label: c.name,
                        value: c.total_paise,
                        sub: `${c.count} payment${c.count === 1 ? '' : 's'}`,
                      }))}
                    />
                  </Card>
                </>
              ) : null}

              {a.top_people.length ? (
                <>
                  <SectionHeader title="People" />
                  <Card padded={false} style={styles.listCard}>
                    {a.top_people.map((p, i) => (
                      <ListRow
                        key={p.person_id}
                        title={p.name}
                        subtitle={`${p.count} payment${
                          p.count === 1 ? '' : 's'
                        }`}
                        right={
                          <View style={styles.alignEnd}>
                            <AmountText
                              paise={p.sent_paise}
                              direction="out"
                              size="sm"
                              decimals="never"
                            />
                            <AmountText
                              paise={p.received_paise}
                              direction="in"
                              size="sm"
                              decimals="never"
                            />
                          </View>
                        }
                        onPress={() =>
                          nav.pushInTab('people', 'PersonDetail', {
                            id: p.person_id,
                          })
                        }
                        divider={i < a.top_people.length - 1}
                      />
                    ))}
                  </Card>
                </>
              ) : null}

              {a.biggest_expense ? (
                <>
                  <SectionHeader title="Biggest single spend" />
                  <Card
                    onPress={() =>
                      nav.pushInTab('transactions', 'TransactionDetail', {
                        id: a.biggest_expense!.transaction_id,
                      })
                    }
                    accessibilityLabel="Open biggest single spend"
                  >
                    <View style={styles.rowBetween}>
                      <View style={styles.flex}>
                        <Text style={[type.bodyStrong, { color: colors.text }]}>
                          {a.biggest_expense.label}
                        </Text>
                        <Text
                          style={[type.caption, { color: colors.textMuted }]}
                        >
                          {formatDayKey(
                            istDayKey(a.biggest_expense.occurred_at),
                            true,
                          )}
                        </Text>
                      </View>
                      <AmountText
                        paise={a.biggest_expense.amount_paise}
                        direction="out"
                        decimals="never"
                      />
                    </View>
                  </Card>
                </>
              ) : null}
              <Text
                style={[type.caption, styles.mtL, { color: colors.textFaint }]}
              >
                Confirmed payments only. Self transfers, loans, investments and
                card payments are not counted as spending.
              </Text>
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center' },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    alignEnd: { alignItems: 'flex-end' },
    mtXs: { marginTop: spacing.xs + 2 },
    mtSm: { marginTop: spacing.sm },
    mtL: { marginTop: spacing.lg },
    mlSm: { marginLeft: spacing.sm },
    label: { ...type.label, color: c.textMuted, marginBottom: 2 },
    listCard: { paddingHorizontal: spacing.lg },
    inputRow: { flexDirection: 'row', alignItems: 'flex-start' },
    applyBtn: { marginLeft: spacing.sm, marginTop: 22 },
    bars: { flexDirection: 'row', alignItems: 'stretch' },
    barCol: { flex: 1, marginHorizontal: 0.5 },
    barHalf: { flex: 1, justifyContent: 'flex-end' },
    barHalfNeg: { justifyContent: 'flex-start' },
    bar: { borderRadius: 2, width: '100%' },
    zero: { height: StyleSheet.hairlineWidth },
    monthNav: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    arrow: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      borderRadius: radii.pill,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.hairlineGold,
      alignItems: 'center',
      justifyContent: 'center',
    },
    disabled: { opacity: 0.35 },
    quoteRow: { flexDirection: 'row' },
    quoteRule: { width: 2, borderRadius: 1, marginRight: spacing.md },
    quote: {
      ...type.body,
      fontFamily: type.serif,
      flex: 1,
      fontSize: 17,
      lineHeight: 24,
    },
  });
