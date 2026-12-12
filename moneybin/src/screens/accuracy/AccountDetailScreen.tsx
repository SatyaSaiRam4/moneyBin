import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BalanceHistory, BalancePoint } from '../../api/accuracyTypes';
import {
  AmountText,
  BigActionButton,
  Card,
  InfoNote,
  MoreOptions,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '../../components';
import type { StringKey } from '../../i18n';
import type { ScreenProps } from '../../navigation/routes';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { addDaysToKey, formatDayKey, istDayKey } from '../../utils/date';
import { formatPaise, MASK } from '../../utils/money';
import { AccountSheet } from '../settings/SettingsSubScreens';

type Range = '30' | '90' | '365';
const RANGE_VALUES: Range[] = ['30', '90', '365'];

/** A15 — account balance over time (opening balance + confirmed flows). */
export function AccountDetailScreen({ params }: ScreenProps<'AccountDetail'>) {
  const t = useT();
  const [range, setRange] = useState<Range>('90');
  const [editing, setEditing] = useState(false);
  const accounts = useQuery(api => api.listAccounts(), []);
  const account = accounts.data?.find(a => a.id === params.id) ?? null;
  const history = useQuery(
    api => {
      const to = istDayKey(new Date());
      return api.getBalanceHistory(params.id, {
        from: addDaysToKey(to, -(Number(range) - 1)),
        to,
      });
    },
    [params.id, range],
  );
  return (
    <Screen
      back
      title={account?.label ?? t('acct.title')}
      eyebrow={
        account
          ? t(`acct.type.${account.type}` as StringKey)
          : undefined
      }
      subtitle={t('acct.sub')}
      guide={{
        key: 'account',
        autoOpen: false,
        steps: [
          { glyph: '📅', text: t('acct.guide.1') },
          { glyph: '📊', text: t('acct.guide.2') },
          { glyph: '✏️', text: t('acct.guide.3') },
        ],
      }}
      refreshing={history.refreshing}
      onRefresh={history.refetch}
    >
      <SegmentedControl
        options={RANGE_VALUES.map(v => ({
          value: v,
          label: t(`acct.range.${v}` as StringKey),
        }))}
        value={range}
        onChange={setRange}
        accessibilityLabel={t('acct.rangeA11y')}
      />
      <View style={styles.mtL} />
      <QueryView query={history}>{h => <Body h={h} />}</QueryView>
      {account ? (
        <BigActionButton
          glyph="✏️"
          variant="secondary"
          label={t('acct.edit')}
          accessibilityHint={t('acct.editHint')}
          onPress={() => setEditing(true)}
          style={styles.mtL}
          testID="account-edit"
        />
      ) : null}
      {account ? (
        <AccountSheet
          item={editing ? account : null}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Screen>
  );
}

function Body({ h }: { h: BalanceHistory }) {
  const { colors } = useTheme();
  const t = useT();
  const { prefs } = usePrefs();
  const fmt = (p: number) =>
    prefs.privacyMode ? MASK : formatPaise(p, { decimals: 'never' });
  const flowDays = h.points.filter(p => p.in_paise || p.out_paise);
  const change = h.current_balance_paise - h.start_balance_paise;
  const totalIn = h.points.reduce((s, p) => s + p.in_paise, 0);
  const totalOut = h.points.reduce((s, p) => s + p.out_paise, 0);
  return (
    <>
      <Card variant="gold">
        <Text style={[type.caption, { color: colors.gold }]}>
          {h.type === 'credit_card' ? t('acct.owed') : t('acct.balance')}
        </Text>
        <AmountText paise={h.current_balance_paise} size="hero" arrow={false} />
        <Text style={[type.body, { color: colors.textMuted }]}>
          {t('acct.asOf', { date: formatDayKey(h.to, true) })}
        </Text>
        <View style={styles.row}>
          <Stat label={t('acct.change')}>
            <AmountText
              paise={Math.abs(change)}
              direction={change >= 0 ? 'in' : 'out'}
              size="sm"
            />
          </Stat>
          <Stat label={t('acct.moneyIn')}>
            <AmountText paise={totalIn} direction="in" size="sm" />
          </Stat>
          <Stat label={t('acct.moneyOut')}>
            <AmountText paise={totalOut} direction="out" size="sm" />
          </Stat>
        </View>
      </Card>

      <SectionHeader title={t('acct.overTime')} />
      <Card>
        {flowDays.length ? (
          <>
            <BalanceChart points={h.points} />
            <Text style={[type.caption, styles.mtS, { color: colors.textMuted }]}>
              {t('acct.chartTap')}
            </Text>
          </>
        ) : (
          <PlainEmptyState
            glyph="🏦"
            title={t('acct.none')}
            body={t('acct.noneBody')}
          />
        )}
      </Card>
      <InfoNote text={h.note} />

      {flowDays.length ? (
        <MoreOptions label={t('acct.busiest')} testID="account-busiest">
          <Card>
            {[...flowDays]
              .sort(
                (a, b) => b.in_paise + b.out_paise - (a.in_paise + a.out_paise),
              )
              .slice(0, 5)
              .map(p => (
                <View
                  key={p.date}
                  style={styles.dayRow}
                  accessible
                  accessibilityLabel={t('acct.dayA11y', {
                    date: formatDayKey(p.date, true),
                    in: fmt(p.in_paise),
                    out: fmt(p.out_paise),
                  })}
                >
                  <Text
                    style={[type.body, styles.flex, { color: colors.text }]}
                  >
                    {formatDayKey(p.date, true)}
                  </Text>
                  <View style={styles.right}>
                    {p.in_paise ? (
                      <AmountText paise={p.in_paise} direction="in" size="sm" />
                    ) : null}
                    {p.out_paise ? (
                      <AmountText
                        paise={p.out_paise}
                        direction="out"
                        size="sm"
                      />
                    ) : null}
                  </View>
                </View>
              ))}
          </Card>
        </MoreOptions>
      ) : null}
    </>
  );
}

function Stat({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.flex}>
      <Text style={[type.caption, { color: colors.textMuted }]}>{label}</Text>
      {children}
    </View>
  );
}

/** Mini balance chart: one bar per day, baseline at the period minimum (handles negatives). */
export function BalanceChart({
  points,
  height = 120,
}: {
  points: BalancePoint[];
  height?: number;
}) {
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  const t = useT();
  const [selected, setSelected] = useState<number | null>(null);
  const bars = useMemo(() => {
    // at most ~60 bars: sample evenly but always keep the last day
    const step = Math.max(1, Math.ceil(points.length / 60));
    const out = points.filter(
      (_, i) => i % step === 0 || i === points.length - 1,
    );
    return out;
  }, [points]);
  const values = bars.map(p => p.balance_paise);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);
  const span = Math.max(1, max - min);
  const shown = selected !== null ? bars[selected] : bars[bars.length - 1];
  const fmt = (p: number) =>
    prefs.privacyMode ? MASK : formatPaise(p, { decimals: 'never' });
  const first = bars[0];
  const last = bars[bars.length - 1];
  return (
    <View
      accessible
      accessibilityLabel={t('acct.chartA11y', {
        from: formatDayKey(first.date),
        to: formatDayKey(last.date),
        start: fmt(first.balance_paise),
        end: fmt(last.balance_paise),
      })}
    >
      <Text style={[type.body, { color: colors.textMuted }]}>
        {formatDayKey(shown.date, true)} ·{' '}
        <Text style={{ color: colors.text }}>{fmt(shown.balance_paise)}</Text>
      </Text>
      <View style={[styles.chart, { height }]}>
        {bars.map((p, i) => {
          const h = Math.max(2, ((p.balance_paise - min) / span) * height);
          const negative = p.balance_paise < 0;
          return (
            <Pressable
              key={p.date}
              style={styles.barSlot}
              onPress={() => setSelected(i === selected ? null : i)}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              hitSlop={4}
            >
              <View
                style={[
                  styles.bar,
                  {
                    height: h,
                    backgroundColor: negative
                      ? colors.moneyOut
                      : i === (selected ?? bars.length - 1)
                      ? colors.gold
                      : colors.goldMuted,
                  },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.axis}>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {formatDayKey(first.date)}
        </Text>
        <Text style={[type.caption, { color: colors.textFaint }]}>
          {formatDayKey(last.date)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginTop: spacing.lg, gap: spacing.md },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  mtL: { marginTop: spacing.lg },
  mtS: { marginTop: spacing.sm },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: spacing.md,
  },
  barSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    paddingHorizontal: 0.5,
  },
  bar: { borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH,
    paddingVertical: spacing.xs,
  },
});
