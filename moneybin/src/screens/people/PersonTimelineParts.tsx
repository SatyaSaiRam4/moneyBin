import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PersonMonthTotal, PersonTimelineRow } from '../../api/types';
import { AmountText, Icon, Sheet, type IconName } from '../../components';
import { useT } from '../../state/PrefsContext';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { dayHeading, formatTime, istDayKey, monthLabel } from '../../utils/date';
import { useMoneyText } from '../insights/widgets';
import type { PeriodSel } from './personTimeline';

/** A small round icon button with a tiny label under it (the person page action row). */
export function ActionButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <View style={styles.actionCircle}>
        <Icon name={icon} size={22} color={colors.accent} />
      </View>
      <Text style={styles.actionLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Dec 2026 · Got ₹500 · Paid ₹200 · Net ₹300" pinned above that month's payments. */
export function MonthHeader({
  month,
  total,
}: {
  month: string;
  total?: PersonMonthTotal;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  const money = useMoneyText();
  const { colors } = useTheme();
  const net = total ? total.got_paise - total.paid_paise : 0;
  return (
    <View style={styles.monthHead} accessibilityRole="header">
      <Text style={styles.monthName}>{monthLabel(month)}</Text>
      {total ? (
        <Text style={styles.monthSum} numberOfLines={2}>
          <Text style={{ color: colors.moneyIn }}>
            {t('v5.got')} {money(total.got_paise)}
          </Text>
          {'  ·  '}
          <Text style={{ color: colors.moneyOut }}>
            {t('v5.paid')} {money(total.paid_paise)}
          </Text>
          {'  ·  '}
          {t('v5.net')} {net < 0 ? '−' : ''}
          {money(Math.abs(net))}
        </Text>
      ) : null}
    </View>
  );
}

export function YearHeader({ year }: { year: string }) {
  const styles = useStyles(makeStyles);
  return (
    <Text style={styles.yearHead} accessibilityRole="header">
      {year}
    </Text>
  );
}

export function DayHeader({ day }: { day: string }) {
  const styles = useStyles(makeStyles);
  return <Text style={styles.dayHead}>{dayHeading(day)}</Text>;
}

/** One payment with this person: ↓ Got / ↑ Paid, amount, small source label, purpose. */
export function TimelineRow({
  tx,
  onPress,
}: {
  tx: PersonTimelineRow;
  onPress: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const money = useMoneyText();
  const got = tx.direction === 'in';
  const tint = got ? colors.moneyIn : colors.moneyOut;
  const what = tx.purpose || tx.note || null;
  const src = [...tx.source_labels, tx.account_label].filter(Boolean).join(' · ');
  const dir = t(got ? 'v5.f.got' : 'v5.f.paid');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('v5.row.a11y', {
        dir,
        a: money(tx.amount_paise),
        date: dayHeading(istDayKey(tx.occurred_at)),
        src,
      })}
      testID={`person-tx-${tx.id}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.dirDot,
          { backgroundColor: got ? colors.moneyInBg : colors.moneyOutBg },
        ]}
      >
        <Icon name={got ? 'arrowIn' : 'arrowOut'} size={18} color={tint} />
      </View>
      <View style={styles.mid}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {what ?? dir}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {formatTime(tx.occurred_at)}
          {src ? ` · ${src}` : ''}
        </Text>
      </View>
      <AmountText
        paise={tx.amount_paise}
        direction={tx.direction}
        arrow={false}
        size="md"
      />
    </Pressable>
  );
}

const YEARS_BACK = 6;

/** Pick one month (or a whole year) like the Reports date picker. */
export function PeriodSheet({
  visible,
  onClose,
  value,
  onPick,
  today,
}: {
  visible: boolean;
  onClose: () => void;
  value: PeriodSel;
  onPick: (p: PeriodSel) => void;
  today: string;
}) {
  const t = useT();
  const styles = useStyles(makeStyles);
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const [year, setYear] = useState(
    value.key === 'pick' ? Number(value.year) : thisYear,
  );
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = (m: number) =>
    monthLabel(`${year}-${pad(m)}`, false).replace(` ${year}`, '');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('v5.ps.title')}>
      <View style={styles.yearRow}>
        <Pressable
          onPress={() => setYear(y => Math.max(thisYear - YEARS_BACK, y - 1))}
          accessibilityRole="button"
          accessibilityLabel={t('h3.prevMonth')}
          style={styles.yearBtn}
          testID="period-year-prev"
        >
          <Icon name="chevronLeft" size={18} />
        </Pressable>
        <Text style={styles.yearText}>{year}</Text>
        <Pressable
          onPress={() => setYear(y => Math.min(thisYear, y + 1))}
          accessibilityRole="button"
          accessibilityLabel={t('h3.nextMonth')}
          style={styles.yearBtn}
          testID="period-year-next"
        >
          <Icon name="chevronRight" size={18} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        {months.map(m => {
          const future = year === thisYear && m > thisMonth;
          const sel =
            value.key === 'pick' &&
            value.year === String(year) &&
            value.month === pad(m);
          return (
            <Pressable
              key={m}
              disabled={future}
              onPress={() => {
                onPick({ key: 'pick', year: String(year), month: pad(m) });
                onClose();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: sel, disabled: future }}
              testID={`period-month-${pad(m)}`}
              style={[styles.cell, sel && styles.cellSel, future && styles.dim]}
            >
              <Text style={[styles.cellText, sel && styles.cellTextSel]}>
                {label(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        onPress={() => {
          onPick({ key: 'pick', year: String(year) });
          onClose();
        }}
        accessibilityRole="button"
        testID="period-whole-year"
        style={[styles.cell, styles.wholeYear]}
      >
        <Text style={styles.cellText}>{t('v5.ps.wholeYear', { y: year })}</Text>
      </Pressable>
    </Sheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    pressed: { opacity: 0.7 },
    action: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
    actionCircle: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actionLabel: {
      ...type.caption,
      color: c.text,
      textAlign: 'center',
      marginTop: spacing.xs,
    },
    monthHead: {
      backgroundColor: c.bg,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    monthName: { ...type.bodyStrong, color: c.text },
    monthSum: { ...type.caption, color: c.textMuted, marginTop: 2 },
    yearHead: {
      ...type.heading,
      color: c.text,
      marginTop: spacing.lg,
    },
    dayHead: {
      ...type.caption,
      color: c.textMuted,
      marginTop: spacing.md,
      marginBottom: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingVertical: spacing.sm,
    },
    dirDot: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    mid: { flex: 1, minWidth: 0, marginRight: spacing.sm },
    rowTitle: { ...type.body, color: c.text },
    rowSub: { ...type.caption, color: c.textMuted },
    yearRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    yearBtn: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    yearText: { ...type.heading, color: c.text },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    cell: {
      width: '23%',
      minHeight: 48,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellSel: { borderColor: c.accent, backgroundColor: c.accentSoft },
    cellText: { ...type.label, color: c.text },
    cellTextSel: { color: c.accent },
    wholeYear: { width: '100%', marginTop: spacing.md },
    dim: { opacity: 0.35 },
  });
