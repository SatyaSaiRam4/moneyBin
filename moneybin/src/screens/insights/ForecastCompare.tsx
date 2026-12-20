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
  PlainEmptyState,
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
import type { StringKey } from '../../i18n';
import { usePrefs, useT } from '../../state/PrefsContext';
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
import { AssumptionsCard, useMaskedText, useMoneyText } from './widgets';

// =====================================================================
// D07 Forecast
// =====================================================================
export function ForecastScreen() {
  const t = useT();
  const money = useMoneyText();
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
      title={t('ins.fc.title')}
      subtitle={t('ins.fc.sub')}
      guide={{
        key: 'forecast',
        steps: [
          { glyph: 'calendar', text: t('ins.fc.guide.1') },
          { glyph: 'cash', text: t('ins.fc.guide.2') },
          { glyph: 'eye', text: t('ins.fc.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <SegmentedControl
        accessibilityLabel={t('ins.fc.periodA11y')}
        options={[
          { value: 'month', label: t('ins.fc.month') },
          { value: 'salary_cycle', label: t('ins.fc.cycle') },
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
        <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
          {t('ins.fc.noSalaryDay')}
        </Text>
      ) : null}

      <View style={styles.mtL}>
        <TextField
          label={t('ins.fc.availLabel')}
          value={availableText}
          onChangeText={setAvailableText}
          keyboardType="decimal-pad"
          prefix="₹"
          placeholder={t('ins.fc.availPlaceholder')}
          hint={t('ins.fc.availHint')}
          testID="forecast-available"
        />
        <Button
          label={t(available === undefined ? 'ins.fc.apply' : 'ins.fc.update')}
          variant="outline"
          testID="forecast-apply"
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
              <InfoNote tone="warning" text={t('ins.fc.needsBalance')} />
            ) : null}
            <Card
              variant="gold"
              style={styles.mtSm}
              accessibilityLabel={`${t('ins.estimate')}. ${
                f.lasts_period
                  ? t('ins.fc.lasts')
                  : t('ins.fc.runsOut', { date: formatDayKey(f.runout_date!) })
              }`}
            >
              <View style={styles.rowBetween}>
                <Text style={[type.body, styles.flex, { color: colors.gold }]}>
                  {t(
                    f.period_type === 'salary_cycle'
                      ? 'ins.fc.untilSalary'
                      : 'ins.fc.untilMonth',
                    { date: formatDayKey(addDaysToKey(f.period.to, -1)) },
                  )}
                </Text>
                <Badge label={t('ins.estimate')} tone="gold" />
              </View>
              <Text
                style={[
                  type.title,
                  styles.mtSm,
                  { color: f.lasts_period ? colors.text : colors.moneyOut },
                ]}
              >
                {f.lasts_period
                  ? t('ins.fc.lasts')
                  : t('ins.fc.runsOut', { date: formatDayKey(f.runout_date!) })}
              </Text>
              <Text style={[type.lead, styles.mtSm, { color: colors.text }]}>
                {f.ending_balance_paise >= 0
                  ? t('ins.fc.sentenceOk', {
                      amount: money(f.ending_balance_paise),
                    })
                  : t('ins.fc.sentenceShort', {
                      amount: money(-f.ending_balance_paise),
                    })}
              </Text>
              <View style={[styles.rowBetween, styles.mtL]}>
                <View>
                  <Text style={styles.label}>{t('ins.fc.endBal')}</Text>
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
                  <Text style={styles.label}>{t('ins.fc.lowest')}</Text>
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

            <SectionHeader title={t('ins.fc.chartTitle')} />
            <Card>
              <BalanceBars days={f.days} runout={f.runout_date} />
            </Card>

            <SectionHeader title={t('ins.fc.inputs')} />
            <Card padded={false} style={styles.listCard}>
              <KeyValue label={t('ins.fc.start')}>
                <AmountText paise={f.starting_balance_paise} size="md" />
              </KeyValue>
              <KeyValue label={t('ins.fc.avg')}>
                <AmountText
                  paise={f.avg_daily_spend_paise}
                  size="md"
                  decimals="never"
                />
              </KeyValue>
              <KeyValue label={t('ins.fc.bills')}>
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
                  title={t('ins.fc.scheduled')}
                  actionLabel={t('ins.fc.allDues')}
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
  const t = useT();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  if (!days.length) {
    return (
      <Text style={{ color: colors.textMuted }}>{t('ins.fc.noDays')}</Text>
    );
  }
  const max = Math.max(1, ...days.map(d => Math.abs(d.balance_paise)));
  const H = 110;
  return (
    <View
      accessible
      accessibilityLabel={`${t('ins.fc.chartA11y', {
        from: formatDayKey(days[0].date),
        to: formatDayKey(days[days.length - 1].date),
      })}${
        runout ? t('ins.fc.chartBelow', { date: formatDayKey(runout) }) : ''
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
          {prefs.privacyMode
            ? t('ins.amountsHidden')
            : t('ins.fc.peak', { amount: formatPaise(max) })}
        </Text>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {formatDayKey(days[days.length - 1].date)}
        </Text>
      </View>
      <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
        {t('ins.fc.legend')}
      </Text>
    </View>
  );
}

// =====================================================================
// D14 Compare periods
// =====================================================================
export function CompareScreen() {
  const t = useT();
  const nav = useNav();
  const money = useMoneyText();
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
      title={t('ins.cmp.title')}
      subtitle={t('ins.cmp.sub')}
      guide={{
        key: 'compare',
        steps: [
          { glyph: 'calendar', text: t('ins.cmp.guide.1') },
          { glyph: 'eye', text: t('ins.cmp.guide.2') },
          { glyph: 'plan', text: t('ins.cmp.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <SegmentedControl
        accessibilityLabel={t('ins.cmp.periodA11y')}
        options={[
          { value: 'month', label: t('ins.cmp.month') },
          { value: 'salary_cycle', label: t('ins.cmp.cycle') },
        ]}
        value={mode}
        onChange={v => setMode(v)}
      />
      {mode === 'salary_cycle' && settings.data && !settings.data.salary_day ? (
        <>
          <InfoNote tone="warning" text={t('ins.cmp.noSalaryDay')} />
          <Button
            icon="settings" label={t('ins.cmp.setDay')}
            variant="outline"
            onPress={() => nav.push('PlanningSettings')}
          />
        </>
      ) : null}
      {mode === 'month' ? (
        <View style={[styles.monthNav, styles.mtSm]}>
          <NavArrow
            dir="left"
            text={t('ins.cmp.prev')}
            label={t('ins.cmp.prevA11y')}
            onPress={() => setMonth(m => shiftMonth(m, -1))}
          />
          <Text style={[type.heading, { color: colors.text }]}>
            {monthLabel(month)}
          </Text>
          <NavArrow
            dir="right"
            text={t('ins.cmp.next')}
            label={t('ins.cmp.nextA11y')}
            disabled={month >= thisMonth}
            onPress={() => setMonth(m => shiftMonth(m, 1))}
          />
        </View>
      ) : null}
      <QueryView query={q}>
        {c => (
          <>
            <Card variant="gold" style={styles.mtSm}>
              <Text style={[type.body, { color: colors.gold }]}>
                {t('ins.cmp.spent', {
                  from: formatDayKey(c.current.from),
                  to: formatDayKey(addDaysToKey(c.current.to, -1)),
                })}
              </Text>
              <AmountText
                paise={c.current.expense_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={colors.text}
              />
              <View style={[styles.row, styles.mtSm]}>
                <Text style={[type.body, { color: colors.textMuted }]}>
                  {t('ins.cmp.before')}{' '}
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
                      label={t(
                        c.expense_change_paise >= 0
                          ? 'ins.cmp.up'
                          : 'ins.cmp.down',
                        { pct: Math.abs(Math.round(c.expense_change_percent)) },
                      )}
                      tone={c.expense_change_paise > 0 ? 'out' : 'in'}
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
                  {t('ins.cmp.running')}
                </Text>
              ) : null}
            </Card>
            <Text style={[type.lead, styles.mtSm, { color: colors.text }]}>
              {Math.abs(c.expense_change_paise) < 100
                ? t('ins.cmp.same')
                : c.expense_change_percent === null
                ? t('ins.cmp.moreNoPct', {
                    amount: money(c.expense_change_paise),
                  })
                : t(
                    c.expense_change_paise > 0
                      ? 'ins.cmp.more'
                      : 'ins.cmp.less',
                    {
                      amount: money(Math.abs(c.expense_change_paise)),
                      pct: Math.abs(Math.round(c.expense_change_percent)),
                    },
                  )}
            </Text>

            <SectionHeader title={t('ins.cmp.words')} />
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

            <SectionHeader title={t('ins.cmp.byType')} />
            {c.rows.length === 0 ? (
              <PlainEmptyState
                glyph="inbox"
                title={t('ins.cmp.none')}
                body={t('ins.cmp.noneBody')}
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
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const max = Math.max(r.current_paise, r.previous_paise, 1);
  const up = r.change_paise > 0;
  return (
    <View
      style={!first && styles.mtL}
      accessible
      accessibilityLabel={t('ins.cmp.rowA11y', {
        name: r.name,
        now: money(r.current_paise),
        was: money(r.previous_paise),
        change:
          r.change_percent === null
            ? t('ins.cmp.new')
            : t(up ? 'ins.cmp.up' : 'ins.cmp.down', {
                pct: Math.abs(Math.round(r.change_percent)),
              }),
      })}
    >
      <View style={styles.rowBetween}>
        <Text style={[type.body, styles.flex, { color: colors.text }]}>
          {r.name}
        </Text>
        <Text
          style={[
            type.caption,
            { color: up ? colors.moneyOut : colors.moneyIn },
          ]}
        >
          {r.change_percent === null
            ? t('ins.cmp.new')
            : t(up ? 'ins.cmp.up' : 'ins.cmp.down', {
                pct: Math.abs(Math.round(r.change_percent)),
              })}
        </Text>
      </View>
      <View style={styles.mtXs}>
        <ProgressBar
          progress={r.current_paise / max}
          color={colors.gold}
          accessibilityLabel={t('ins.cmp.nowBar', { name: r.name })}
        />
      </View>
      <View style={styles.mtXs}>
        <ProgressBar
          progress={r.previous_paise / max}
          color={colors.textFaint}
          height={4}
          accessibilityLabel={t('ins.cmp.wasBar', { name: r.name })}
        />
      </View>
      <View style={[styles.rowBetween, styles.mtXs]}>
        <AmountText paise={r.current_paise} size="sm" decimals="never" />
        <View style={styles.row}>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {t('ins.cmp.was')}
          </Text>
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
          {t('ins.cmp.mainly', { name: r.top_merchant })}
        </Text>
      ) : null}
    </View>
  );
}

function NavArrow({
  text,
  label,
  onPress,
  disabled,
}: {
  dir: 'left' | 'right';
  text: string;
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
      <Text style={[type.button, { color: colors.gold }]}>{text}</Text>
    </Pressable>
  );
}

// =====================================================================
// D18 Annual summary
// =====================================================================
export function AnnualSummaryScreen() {
  const t = useT();
  const money = useMoneyText();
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
      title={t('ins.yr.title', { year })}
      subtitle={t('ins.yr.sub')}
      guide={{
        key: 'year',
        steps: [
          { glyph: 'calendar', text: t('ins.yr.guide.1') },
          { glyph: 'wallet', text: t('ins.yr.guide.2') },
          { glyph: 'plan', text: t('ins.yr.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <View style={styles.monthNav}>
        <NavArrow
          dir="left"
          text={t('ins.yr.prev')}
          label={t('ins.yr.prevA11y')}
          onPress={() => setYear(y => y - 1)}
        />
        <Text style={[type.heading, { color: colors.text }]}>{year}</Text>
        <NavArrow
          dir="right"
          text={t('ins.yr.next')}
          label={t('ins.yr.nextA11y')}
          disabled={year >= thisYear}
          onPress={() => setYear(y => y + 1)}
        />
      </View>
      <QueryView query={q}>
        {a =>
          a.transaction_count === 0 ? (
            <PlainEmptyState
              glyph="receipt"
              title={t('ins.yr.empty', { year })}
              body={t('ins.yr.emptyBody')}
              actionLabel={t('ins.yr.import')}
              onAction={() => nav.push('Import')}
            />
          ) : (
            <>
              <Card variant="gold" style={styles.mtSm}>
                <Text style={[type.body, { color: colors.gold }]}>
                  {t('ins.yr.rate')}
                </Text>
                <Text
                  style={[type.display, { color: colors.text }]}
                  accessibilityLabel={
                    a.savings_rate === null
                      ? t('ins.yr.rateNone')
                      : t('ins.yr.rateSentence', {
                          pct: Math.round(a.savings_rate),
                        })
                  }
                >
                  {a.savings_rate === null
                    ? '—'
                    : `${Math.round(a.savings_rate)}%`}
                </Text>
                <Text style={[type.lead, { color: colors.text }]}>
                  {a.savings_rate === null
                    ? t('ins.yr.rateNone')
                    : a.savings_rate < 0
                    ? t('ins.yr.rateNeg')
                    : t('ins.yr.rateSentence', {
                        pct: Math.round(a.savings_rate),
                      })}
                </Text>
                <View style={[styles.rowBetween, styles.mtL]}>
                  <View>
                    <Text style={styles.label}>{t('ins.yr.in')}</Text>
                    <AmountText
                      paise={a.income_paise}
                      direction="in"
                      decimals="never"
                    />
                  </View>
                  <View>
                    <Text style={styles.label}>{t('ins.yr.out')}</Text>
                    <AmountText
                      paise={a.expense_paise}
                      direction="out"
                      decimals="never"
                    />
                  </View>
                  <View style={styles.alignEnd}>
                    <Text style={styles.label}>{t('ins.yr.kept')}</Text>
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

              <SectionHeader title={t('ins.yr.highlights')} />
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

              <SectionHeader title={t('ins.yr.months')} />
              <Card>
                <Text style={[type.caption, { color: colors.textMuted }]}>
                  {t('ins.yr.chartNote')}
                </Text>
                <BarChart
                  data={a.months.map((m, i) => ({
                    key: m.month,
                    label: t(`ui.month.${i + 1}` as StringKey).slice(0, 3),
                    value: m.expense_paise,
                  }))}
                  highlightKey={a.biggest_month?.month}
                  labelEvery={1}
                />
                {a.biggest_month ? (
                  <View style={[styles.rowBetween, styles.mtL]}>
                    <Text style={[type.small, { color: colors.textMuted }]}>
                      {t('ins.yr.biggest', {
                        month: t(
                          `ui.month.${Number(
                            a.biggest_month.month.slice(5),
                          )}` as StringKey,
                        ),
                      })}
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
                      {t('ins.yr.lightest', {
                        month: t(
                          `ui.month.${Number(
                            a.lowest_month.month.slice(5),
                          )}` as StringKey,
                        ),
                      })}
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
                  <SectionHeader title={t('ins.yr.topCats')} />
                  <Card>
                    <BreakdownList
                      rows={a.top_categories.map(c => ({
                        key: c.name,
                        label: c.name,
                        value: c.total_paise,
                        sub: t(
                          c.count === 1
                            ? 'ins.yr.count.one'
                            : 'ins.yr.count.other',
                          {
                            n: c.count,
                          },
                        ),
                      }))}
                    />
                  </Card>
                </>
              ) : null}

              {a.top_merchants.length ? (
                <>
                  <SectionHeader title={t('ins.yr.topShops')} />
                  <Card>
                    <BreakdownList
                      rows={a.top_merchants.map(c => ({
                        key: c.name,
                        label: c.name,
                        value: c.total_paise,
                        sub: t(
                          c.count === 1
                            ? 'ins.yr.count.one'
                            : 'ins.yr.count.other',
                          {
                            n: c.count,
                          },
                        ),
                      }))}
                    />
                  </Card>
                </>
              ) : null}

              {a.top_people.length ? (
                <>
                  <SectionHeader title={t('ins.yr.people')} />
                  <Card padded={false} style={styles.listCard}>
                    {a.top_people.map((p, i) => (
                      <ListRow
                        key={p.person_id}
                        title={p.name}
                        subtitle={t('ins.yr.personSub', {
                          count: t(
                            p.count === 1
                              ? 'ins.yr.count.one'
                              : 'ins.yr.count.other',
                            { n: p.count },
                          ),
                          paid: money(p.sent_paise),
                          got: money(p.received_paise),
                        })}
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
                  <SectionHeader title={t('ins.yr.biggestSpend')} />
                  <Card
                    onPress={() =>
                      nav.pushInTab('transactions', 'TransactionDetail', {
                        id: a.biggest_expense!.transaction_id,
                      })
                    }
                    accessibilityLabel={t('ins.yr.biggestA11y', {
                      name: a.biggest_expense.label,
                      amount: money(a.biggest_expense.amount_paise),
                    })}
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
                style={[type.caption, styles.mtL, { color: colors.textMuted }]}
              >
                {t('ins.yr.foot')}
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
      minWidth: MIN_TOUCH,
      minHeight: MIN_TOUCH,
      paddingHorizontal: spacing.md,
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
