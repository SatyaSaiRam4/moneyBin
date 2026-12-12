/**
 * D09 money leaks, D10 subscription & recurring bill detection, D12 upcoming dues.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  Due,
  Leak,
  LeakVerdict,
  RecurringSuggestion,
  RecurringType,
} from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  ListRow,
  QueryView,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatDayKey, relativeTime } from '../../utils/date';
import {
  AssumptionsCard,
  DUE_TYPE_LABEL,
  dueWhen,
  useMaskedText,
} from './widgets';

const TYPE_LABEL: Record<RecurringType, string> = {
  subscription: 'Subscription',
  bill: 'Bill',
  emi: 'EMI',
  card_bill: 'Card bill',
};

// =====================================================================
// D09 Money leaks
// =====================================================================
export function MoneyLeaksScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.getLeaks(), []);
  return (
    <Screen
      back
      title="Money leaks"
      eyebrow="Small spends that add up"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <QueryView query={q}>
        {r => (
          <>
            <Card variant="gold">
              <Text style={[type.label, { color: colors.gold }]}>
                {r.avoidable_yearly_paise > 0
                  ? 'You could save a year'
                  : 'If these habits continue, a year'}
              </Text>
              <AmountText
                paise={
                  r.avoidable_yearly_paise > 0
                    ? r.avoidable_yearly_paise
                    : r.potential_yearly_paise
                }
                size="hero"
                arrow={false}
                decimals="never"
                color={colors.text}
              />
              <View style={[styles.row, styles.mtSm]}>
                <AmountText
                  paise={
                    r.avoidable_yearly_paise > 0
                      ? r.avoidable_monthly_paise
                      : r.potential_monthly_paise
                  }
                  size="sm"
                  muted
                  decimals="never"
                />
                <Text style={[type.small, { color: colors.textMuted }]}>
                  {' '}
                  a month ·{' '}
                  {r.avoidable_yearly_paise > 0
                    ? 'from items you marked avoidable'
                    : 'from items you have not marked fine'}
                </Text>
              </View>
            </Card>
            {r.items.length === 0 ? (
              <EmptyState
                icon="check"
                title="No leaks spotted"
                body={`No merchant shows up 4+ times a month for small amounts in the last ${r.window_days} days.`}
              />
            ) : (
              <>
                <SectionHeader title="Worth a look" />
                {r.items.map(l => (
                  <LeakCard key={l.key} l={l} />
                ))}
              </>
            )}
            <AssumptionsCard items={r.assumptions} />
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function LeakCard({ l }: { l: Leak }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const mutate = useMutate();
  const set = (v: LeakVerdict | null) =>
    mutate(api => api.markLeak(l.key, v), {
      success:
        v === 'avoidable'
          ? 'Marked avoidable'
          : v === 'fine'
          ? 'Marked fine'
          : 'Cleared',
    });
  return (
    <Card style={[styles.mbSm, l.verdict === 'fine' && styles.dim]}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {l.merchant}
          </Text>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {mask(l.note)}
          </Text>
        </View>
        <Badge
          label={
            l.reason === 'subscription'
              ? 'Subscription'
              : l.reason === 'frequent_small'
              ? `${l.per_month_count}× / month`
              : 'Avoidable'
          }
          tone={l.reason === 'subscription' ? 'gold' : 'warning'}
        />
      </View>
      <View style={[styles.rowBetween, styles.mtMd]}>
        <View>
          <Text style={styles.label}>Monthly</Text>
          <AmountText paise={l.monthly_cost_paise} size="md" decimals="never" />
        </View>
        <View style={styles.alignEnd}>
          <Text style={styles.label}>Yearly</Text>
          <AmountText
            paise={l.yearly_cost_paise}
            size="md"
            color={colors.gold}
            decimals="never"
          />
        </View>
      </View>
      {l.last_at ? (
        <Text style={[type.caption, styles.mtSm, { color: colors.textFaint }]}>
          Last paid {relativeTime(l.last_at)}
        </Text>
      ) : null}
      <View style={[styles.row, styles.mtMd]}>
        <Chip
          label="Avoidable"
          selected={l.verdict === 'avoidable'}
          onPress={() => set(l.verdict === 'avoidable' ? null : 'avoidable')}
          accessibilityLabel={`Mark ${l.merchant} as avoidable`}
        />
        <View style={styles.gapSm} />
        <Chip
          label="It's fine"
          selected={l.verdict === 'fine'}
          onPress={() => set(l.verdict === 'fine' ? null : 'fine')}
          accessibilityLabel={`Mark ${l.merchant} as fine`}
        />
      </View>
    </Card>
  );
}

// =====================================================================
// D10 Detected subscriptions & recurring bills
// =====================================================================
export function SubscriptionsScreen() {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.listRecurringSuggestions(), []);
  return (
    <Screen
      back
      title="Detected bills"
      eyebrow="Subscriptions & repeating payments"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
      right={
        <Button
          label="My bills"
          size="sm"
          variant="outline"
          onPress={() => nav.push('Recurring')}
        />
      }
    >
      <Text style={[type.small, styles.mbL, { color: colors.textMuted }]}>
        Same payee, a similar amount (±10%), paid weekly, monthly or yearly at
        least 3 times. Nothing is added until you confirm.
      </Text>
      <QueryView query={q}>
        {items =>
          items.length === 0 ? (
            <EmptyState
              icon="check"
              title="Nothing new detected"
              body="When a payment repeats regularly, it will show up here for you to confirm."
              actionLabel="See my bills"
              onAction={() => nav.push('Recurring')}
            />
          ) : (
            <>
              {items.map(s => (
                <SuggestionCard key={s.key} s={s} />
              ))}
            </>
          )
        }
      </QueryView>
    </Screen>
  );
}

function SuggestionCard({ s }: { s: RecurringSuggestion }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const mutate = useMutate();
  const [type_, setType] = useState<RecurringType>(s.type);
  const [showTip, setShowTip] = useState(false);
  return (
    <Card style={styles.mbSm}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {s.name}
          </Text>
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {mask(s.basis)}
          </Text>
        </View>
        <View style={styles.alignEnd}>
          <AmountText paise={s.amount_paise} size="md" />
          <Text style={[type.caption, { color: colors.textMuted }]}>
            {s.cadence}
          </Text>
        </View>
      </View>
      <View style={[styles.rowBetween, styles.mtMd]}>
        <Text style={[type.small, { color: colors.text }]}>
          Next due {formatDayKey(s.next_due, true)}
        </Text>
        <Badge
          label={`${Math.round(s.confidence * 100)}% match`}
          tone="neutral"
        />
      </View>
      <Text style={[styles.label, styles.mtMd]}>Looks like</Text>
      <View style={styles.wrapRow}>
        {(Object.keys(TYPE_LABEL) as RecurringType[]).map(t => (
          <View key={t} style={styles.chipGap}>
            <Chip
              compact
              label={TYPE_LABEL[t]}
              selected={type_ === t}
              onPress={() => setType(t)}
            />
          </View>
        ))}
      </View>
      <Pressable
        onPress={() => setShowTip(v => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showTip }}
        accessibilityLabel="How to cancel"
        style={styles.tipToggle}
      >
        <Text style={[type.caption, { color: colors.gold }]}>
          {showTip ? 'Hide how to cancel' : 'How to cancel'}
        </Text>
      </Pressable>
      {showTip ? (
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {s.cancellation_tip}
        </Text>
      ) : null}
      <View style={[styles.row, styles.mtMd]}>
        <Button
          label="Add to bills"
          size="sm"
          style={styles.flex}
          onPress={() =>
            mutate(
              api =>
                api.confirmRecurringSuggestion({ key: s.key, type: type_ }),
              { success: `${s.name} added to your bills` },
            )
          }
        />
        <View style={styles.gapSm} />
        <Button
          label="Not recurring"
          size="sm"
          variant="ghost"
          style={styles.flex}
          onPress={() =>
            mutate(api => api.dismissRecurringSuggestion(s.key), {
              success: 'Hidden',
            })
          }
        />
      </View>
    </Card>
  );
}

// =====================================================================
// D12 Upcoming dues
// =====================================================================
export function UpcomingDuesScreen() {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [days, setDays] = useState<'30' | '60' | '90'>('30');
  const q = useQuery(api => api.getUpcomingDues(Number(days)), [days]);
  return (
    <Screen
      back
      title="Upcoming dues"
      eyebrow="EMIs, card bills, bills & subscriptions"
      refreshing={q.refreshing}
      onRefresh={q.refetch}
      right={
        <Button
          label="Manage"
          size="sm"
          variant="outline"
          onPress={() => nav.push('Recurring')}
        />
      }
    >
      <SegmentedControl
        accessibilityLabel="How far ahead"
        options={[
          { value: '30', label: '30 days' },
          { value: '60', label: '60 days' },
          { value: '90', label: '90 days' },
        ]}
        value={days}
        onChange={setDays}
      />
      <QueryView query={q}>
        {d => (
          <>
            <Card variant="gold" style={styles.mtL}>
              <Text style={[type.label, { color: colors.gold }]}>
                Due in the next {d.days} days
              </Text>
              <AmountText
                paise={d.total_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={colors.text}
              />
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {d.items.length} payment{d.items.length === 1 ? '' : 's'}
                {d.overdue_count ? ` · ${d.overdue_count} overdue` : ''}
              </Text>
            </Card>
            {d.items.length === 0 ? (
              <EmptyState
                title="Nothing due"
                body="Add EMIs, credit-card bills and subscriptions to plan for them."
                actionLabel="Add a bill"
                onAction={() => nav.push('Recurring')}
              />
            ) : (
              <Card padded={false} style={[styles.listCard, styles.mtL]}>
                {d.items.map((x, i) => (
                  <DueRow
                    key={`${x.id}-${x.due_date}`}
                    x={x}
                    last={i === d.items.length - 1}
                  />
                ))}
              </Card>
            )}
            <Text
              style={[type.caption, styles.mtL, { color: colors.textFaint }]}
            >
              EMI amounts left are estimates (remaining instalments × EMI, so
              they include interest). Loans you owe people come from your
              confirmed obligations.
            </Text>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function DueRow({ x, last }: { x: Due; last: boolean }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const nav = useNav();
  const extra =
    x.type === 'emi' && x.remaining_installments !== null
      ? ` · ${x.remaining_installments} EMI${
          x.remaining_installments === 1 ? '' : 's'
        } left`
      : '';
  return (
    <ListRow
      title={x.name}
      subtitle={`${DUE_TYPE_LABEL[x.type]} · ${dueWhen(x)}${extra}`}
      right={
        <View style={styles.alignEnd}>
          <AmountText paise={x.amount_paise} size="sm" decimals="never" />
          {x.overdue ? (
            <Badge label="Overdue" tone="out" />
          ) : x.days_left <= 3 ? (
            <Badge label="Soon" tone="warning" />
          ) : x.outstanding_estimate_paise && x.type === 'emi' ? (
            <View style={styles.row}>
              <Text style={[type.caption, { color: colors.textFaint }]}>
                left ≈{' '}
              </Text>
              <AmountText
                paise={x.outstanding_estimate_paise}
                size="sm"
                muted
                decimals="never"
              />
            </View>
          ) : null}
        </View>
      }
      onPress={() =>
        x.source === 'recurring'
          ? nav.push('Recurring')
          : nav.switchTab('people')
      }
      divider={!last}
    />
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center' },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    alignEnd: { alignItems: 'flex-end' },
    mtSm: { marginTop: spacing.sm },
    mtMd: { marginTop: spacing.md },
    mtL: { marginTop: spacing.lg },
    mbSm: { marginBottom: spacing.md },
    mbL: { marginBottom: spacing.lg },
    gapSm: { width: spacing.sm },
    chipGap: { marginRight: spacing.xs, marginTop: spacing.xs },
    dim: { opacity: 0.6 },
    label: { ...type.label, color: c.textMuted, marginBottom: 2 },
    listCard: { paddingHorizontal: spacing.lg },
    tipToggle: {
      minHeight: 44,
      justifyContent: 'center',
      alignSelf: 'flex-start',
      borderRadius: radii.sm,
    },
  });
