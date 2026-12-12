import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BalanceHistory, BalancePoint } from '../../api/accuracyTypes';
import {
  AmountText,
  Button,
  Card,
  EmptyState,
  InfoNote,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '../../components';
import type { ScreenProps } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import { useQuery } from '../../state/useQuery';
import { MIN_TOUCH, spacing, type, useTheme } from '../../theme';
import { addDaysToKey, formatDayKey, istDayKey } from '../../utils/date';
import { formatPaise, MASK } from '../../utils/money';
import { AccountSheet } from '../settings/SettingsSubScreens';

type Range = '30' | '90' | '365';
const RANGES: { value: Range; label: string }[] = [
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '1 year' },
];
const TYPE_LABEL: Record<string, string> = {
  bank: 'Bank account',
  wallet: 'Wallet',
  cash: 'Cash',
  credit_card: 'Credit card',
};

/** A15 — account balance over time (opening balance + confirmed flows). */
export function AccountDetailScreen({ params }: ScreenProps<'AccountDetail'>) {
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
      title={account?.label ?? 'Account'}
      eyebrow={account ? TYPE_LABEL[account.type] : 'Balance'}
      refreshing={history.refreshing}
      onRefresh={history.refetch}
      right={
        account ? (
          <Button
            label="Edit"
            size="sm"
            variant="ghost"
            onPress={() => setEditing(true)}
            accessibilityHint="Edit this account's name and opening balance"
          />
        ) : undefined
      }
    >
      <SegmentedControl
        options={RANGES}
        value={range}
        onChange={setRange}
        accessibilityLabel="Balance period"
      />
      <View style={styles.mtL} />
      <QueryView query={history}>{h => <Body h={h} />}</QueryView>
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
  const flowDays = h.points.filter(p => p.in_paise || p.out_paise);
  const change = h.current_balance_paise - h.start_balance_paise;
  const totalIn = h.points.reduce((s, p) => s + p.in_paise, 0);
  const totalOut = h.points.reduce((s, p) => s + p.out_paise, 0);
  return (
    <>
      <Card variant="gold">
        <Text style={[type.label, { color: colors.gold }]}>
          {h.type === 'credit_card' ? 'AMOUNT OWED' : 'BALANCE'}
        </Text>
        <AmountText paise={h.current_balance_paise} size="hero" arrow={false} />
        <Text style={[type.small, { color: colors.textMuted }]}>
          as of {formatDayKey(h.to, true)}
        </Text>
        <View style={styles.row}>
          <Stat label="Change">
            <AmountText
              paise={Math.abs(change)}
              direction={change >= 0 ? 'in' : 'out'}
              size="sm"
            />
          </Stat>
          <Stat label="Money in">
            <AmountText paise={totalIn} direction="in" size="sm" />
          </Stat>
          <Stat label="Money out">
            <AmountText paise={totalOut} direction="out" size="sm" />
          </Stat>
        </View>
      </Card>

      <SectionHeader title="Balance over time" />
      <Card>
        {flowDays.length ? (
          <BalanceChart points={h.points} />
        ) : (
          <EmptyState
            compact
            icon="list"
            title="No payments on this account"
            body="Link payments to this account (when adding or editing them) to see the balance move."
          />
        )}
      </Card>
      <InfoNote text={h.note} />

      {flowDays.length ? (
        <>
          <SectionHeader title="Busiest days" />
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
                  accessibilityLabel={`${formatDayKey(p.date, true)}`}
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
        </>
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
      accessibilityLabel={`Balance chart from ${formatDayKey(
        first.date,
      )} to ${formatDayKey(last.date)}. Starts at ${fmt(
        first.balance_paise,
      )}, ends at ${fmt(last.balance_paise)}.`}
    >
      <Text style={[type.small, { color: colors.textMuted }]}>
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
