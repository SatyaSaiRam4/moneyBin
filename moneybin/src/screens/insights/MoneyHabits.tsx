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
  BigActionButton,
  PlainEmptyState,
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
import type { StringKey } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { ConfirmSheet } from '../shared/Pickers';
import {
  AssumptionsCard,
  dueTypeLabel,
  dueWhen,
  useMaskedText,
  useMoneyText,
} from './widgets';

const TYPES: RecurringType[] = ['subscription', 'bill', 'emi', 'card_bill'];

// =====================================================================
// D09 Money leaks
// =====================================================================
export function MoneyLeaksScreen() {
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.getLeaks(), []);
  return (
    <Screen
      back
      title={t('ins.lk.title')}
      subtitle={t('ins.lk.sub')}
      guide={{
        key: 'leaks',
        steps: [
          { glyph: 'tag', text: t('ins.lk.guide.1') },
          { glyph: 'scissors', text: t('ins.lk.guide.2') },
          { glyph: 'wallet', text: t('ins.lk.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <QueryView query={q}>
        {r => (
          <>
            <Card variant="gold">
              <Text style={[type.body, { color: colors.gold }]}>
                {r.avoidable_yearly_paise > 0
                  ? t('ins.lk.saveYear')
                  : t('ins.lk.ifContinue')}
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
              <Text
                style={[type.body, styles.mtSm, { color: colors.textMuted }]}
              >
                {r.avoidable_yearly_paise > 0
                  ? t('ins.lk.perMonthAvoid', {
                      amount: money(r.avoidable_monthly_paise),
                    })
                  : t('ins.lk.perMonthAll', {
                      amount: money(r.potential_monthly_paise),
                    })}
              </Text>
            </Card>
            {r.items.length === 0 ? (
              <PlainEmptyState
                glyph="checkCircle"
                title={t('ins.lk.none')}
                body={t('ins.lk.noneBody', { n: r.window_days })}
              />
            ) : (
              <>
                <SectionHeader title={t('ins.lk.worth')} />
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
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const mutate = useMutate();
  const set = (v: LeakVerdict | null) =>
    mutate(api => api.markLeak(l.key, v), {
      success:
        v === 'avoidable'
          ? t('ins.lk.markedAvoid')
          : v === 'fine'
          ? t('ins.lk.markedFine')
          : t('ins.lk.cleared'),
    });
  return (
    <Card
      style={[styles.mbSm, l.verdict === 'fine' && styles.dim]}
      accessibilityLabel={t('ins.lk.cardA11y', {
        name: l.merchant,
        month: money(l.monthly_cost_paise),
        year: money(l.yearly_cost_paise),
      })}
    >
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
              ? t('ins.lk.badgeSub')
              : l.reason === 'frequent_small'
              ? t('ins.lk.badgeFreq', { n: l.per_month_count })
              : t('ins.lk.badgeAvoid')
          }
          tone={l.reason === 'subscription' ? 'gold' : 'warning'}
        />
      </View>
      <View style={[styles.rowBetween, styles.mtMd]}>
        <View>
          <Text style={styles.label}>{t('ins.lk.monthly')}</Text>
          <AmountText paise={l.monthly_cost_paise} size="md" decimals="never" />
        </View>
        <View style={styles.alignEnd}>
          <Text style={styles.label}>{t('ins.lk.yearly')}</Text>
          <AmountText
            paise={l.yearly_cost_paise}
            size="md"
            color={colors.gold}
            decimals="never"
          />
        </View>
      </View>
      {l.last_at ? (
        <Text style={[type.caption, styles.mtSm, { color: colors.textMuted }]}>
          {t('ins.lk.last', { when: relativeTime(l.last_at) })}
        </Text>
      ) : null}
      <View style={[styles.row, styles.mtMd]}>
        <Chip
          label={t('ins.lk.avoid')}
          selected={l.verdict === 'avoidable'}
          onPress={() => set(l.verdict === 'avoidable' ? null : 'avoidable')}
          accessibilityLabel={t('ins.lk.avoidA11y', { name: l.merchant })}
        />
        <View style={styles.gapSm} />
        <Chip
          label={t('ins.lk.fine')}
          selected={l.verdict === 'fine'}
          onPress={() => set(l.verdict === 'fine' ? null : 'fine')}
          accessibilityLabel={t('ins.lk.fineA11y', { name: l.merchant })}
        />
      </View>
    </Card>
  );
}

// =====================================================================
// D10 Detected subscriptions & recurring bills
// =====================================================================
export function SubscriptionsScreen() {
  const t = useT();
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.listRecurringSuggestions(), []);
  return (
    <Screen
      back
      title={t('ins.sb.title')}
      subtitle={t('ins.sb.sub')}
      guide={{
        key: 'subscriptions',
        steps: [
          { glyph: 'repeat', text: t('ins.sb.guide.1') },
          { glyph: 'tag', text: t('ins.sb.guide.2') },
          { glyph: 'checkCircle', text: t('ins.sb.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <Button
        label={t('ins.sb.myBills')}
        variant="outline"
        onPress={() => nav.push('Recurring')}
        accessibilityHint={t('ins.sb.myBillsA11y')}
        testID="subs-my-bills"
      />
      <Text
        style={[
          type.body,
          styles.mbL,
          styles.mtSm,
          { color: colors.textMuted },
        ]}
      >
        {t('ins.sb.explain')}
      </Text>
      <QueryView query={q}>
        {items =>
          items.length === 0 ? (
            <PlainEmptyState
              glyph="checkCircle"
              title={t('ins.sb.none')}
              body={t('ins.sb.noneBody')}
              actionLabel={t('ins.sb.seeBills')}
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

export function SuggestionCard({ s }: { s: RecurringSuggestion }) {
  const t = useT();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const mutate = useMutate();
  const [type_, setType] = useState<RecurringType>(s.type);
  const [showTip, setShowTip] = useState(false);
  const [dismissing, setDismissing] = useState(false);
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
            {t(`plan.r.cad.${s.cadence}` as StringKey)}
          </Text>
        </View>
      </View>
      <View style={[styles.rowBetween, styles.mtMd]}>
        <Text style={[type.body, styles.flex, { color: colors.text }]}>
          {t('ins.sb.next', { date: formatDayKey(s.next_due, true) })}
        </Text>
        <Badge
          label={t('ins.sb.match', { pct: Math.round(s.confidence * 100) })}
          tone="neutral"
        />
      </View>
      <Text style={[styles.label, styles.mtMd]}>{t('ins.sb.looksLike')}</Text>
      <View style={styles.wrapRow}>
        {TYPES.map(k => (
          <View key={k} style={styles.chipGap}>
            <Chip
              label={t(`plan.r.type.${k}` as StringKey)}
              selected={type_ === k}
              onPress={() => setType(k)}
            />
          </View>
        ))}
      </View>
      <Pressable
        onPress={() => setShowTip(v => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: showTip }}
        style={styles.tipToggle}
      >
        <Text style={[type.body, { color: colors.gold }]}>
          {showTip ? t('ins.sb.hideCancel') : t('ins.sb.howCancel')}
        </Text>
      </Pressable>
      {showTip ? (
        <Text style={[type.body, { color: colors.textMuted }]}>
          {s.cancellation_tip}
        </Text>
      ) : null}
      <BigActionButton
        label={t('ins.sb.add')}
        style={styles.mtMd}
        testID={`subs-add-${s.key}`}
        onPress={() =>
          mutate(
            api => api.confirmRecurringSuggestion({ key: s.key, type: type_ }),
            { success: t('ins.sb.added', { name: s.name }) },
          )
        }
      />
      <Button
        label={t('ins.sb.dismiss')}
        variant="ghost"
        onPress={() => setDismissing(true)}
        testID={`subs-dismiss-${s.key}`}
      />
      <ConfirmSheet
        visible={dismissing}
        onClose={() => setDismissing(false)}
        title={t('ins.sb.dismissQ', { name: s.name })}
        body={t('ins.sb.dismissBody')}
        confirmLabel={t('ins.sb.dismissYes')}
        onConfirm={() => {
          setDismissing(false);
          mutate(api => api.dismissRecurringSuggestion(s.key), {
            success: t('ins.sb.hidden'),
          });
        }}
      />
    </Card>
  );
}

// =====================================================================
// D12 Upcoming dues
// =====================================================================
export function UpcomingDuesScreen() {
  const t = useT();
  const money = useMoneyText();
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [days, setDays] = useState<'30' | '60' | '90'>('30');
  const q = useQuery(api => api.getUpcomingDues(Number(days)), [days]);
  return (
    <Screen
      back
      title={t('ins.ud.title')}
      subtitle={t('ins.ud.sub')}
      guide={{
        key: 'dues',
        steps: [
          { glyph: 'calendar', text: t('ins.ud.guide.1') },
          { glyph: 'alert', text: t('ins.ud.guide.2') },
          { glyph: 'edit', text: t('ins.ud.guide.3') },
        ],
      }}
      refreshing={q.refreshing}
      onRefresh={q.refetch}
    >
      <Button
        label={t('ins.ud.manage')}
        variant="outline"
        onPress={() => nav.push('Recurring')}
        style={styles.mbL}
        testID="dues-manage"
      />
      <SegmentedControl
        accessibilityLabel={t('ins.ud.daysA11y')}
        options={[
          { value: '30', label: t('ins.ud.days', { n: 30 }) },
          { value: '60', label: t('ins.ud.days', { n: 60 }) },
          { value: '90', label: t('ins.ud.days', { n: 90 }) },
        ]}
        value={days}
        onChange={setDays}
      />
      <QueryView query={q}>
        {d => (
          <>
            <Card
              variant="gold"
              style={styles.mtL}
              accessibilityLabel={t('ins.ud.totalA11y', {
                amount: money(d.total_paise),
                n: d.days,
              })}
            >
              <Text style={[type.body, { color: colors.gold }]}>
                {t('ins.ud.total', { n: d.days })}
              </Text>
              <AmountText
                paise={d.total_paise}
                size="hero"
                arrow={false}
                decimals="never"
                color={colors.text}
              />
              <Text style={[type.body, { color: colors.textMuted }]}>
                {t(
                  d.items.length === 1
                    ? 'ins.ud.count.one'
                    : 'ins.ud.count.other',
                  { n: d.items.length },
                )}
                {d.overdue_count
                  ? t('ins.ud.late', { n: d.overdue_count })
                  : ''}
              </Text>
            </Card>
            {d.items.length === 0 ? (
              <PlainEmptyState
                glyph="checkCircle"
                title={t('ins.ud.none')}
                body={t('ins.ud.noneBody')}
                actionLabel={t('ins.ud.add')}
                actionGlyph="plus"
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
              style={[type.caption, styles.mtL, { color: colors.textMuted }]}
            >
              {t('ins.ud.foot')}
            </Text>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

function DueRow({ x, last }: { x: Due; last: boolean }) {
  const t = useT();
  const money = useMoneyText();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const nav = useNav();
  const extra =
    x.type === 'emi' && x.remaining_installments !== null
      ? t(
          x.remaining_installments === 1
            ? 'ins.ud.emisLeft.one'
            : 'ins.ud.emisLeft.other',
          { n: x.remaining_installments },
        )
      : '';
  const kind = dueTypeLabel(t, x.type);
  const when = dueWhen(x, t);
  return (
    <ListRow
      title={x.name}
      subtitle={`${kind} · ${when}${extra}`}
      accessibilityLabel={t('ins.dues.rowA11y', {
        name: x.name,
        type: kind,
        when,
        amount: money(x.amount_paise),
      })}
      right={
        <View style={styles.alignEnd}>
          <AmountText paise={x.amount_paise} size="sm" decimals="never" />
          {x.overdue ? (
            <Badge label={t('ins.badge.overdue')} tone="out" />
          ) : x.days_left <= 3 ? (
            <Badge label={t('ins.badge.soon')} tone="warning" />
          ) : x.outstanding_estimate_paise && x.type === 'emi' ? (
            <View style={styles.row}>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('ins.ud.leftAbout')}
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
