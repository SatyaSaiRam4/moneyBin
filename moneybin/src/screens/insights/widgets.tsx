/**
 * Small insight widgets reused on Home, Plan, transaction detail and the review inbox.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Due, Transaction } from '../../api/types';
import {
  AmountText,
  Badge,
  Button,
  Card,
  ErrorState,
  Icon,
  ListRow,
  Skeleton,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatDayKey } from '../../utils/date';
import { formatPaise, MASK } from '../../utils/money';

/** Replace ₹ amounts inside server-written sentences when privacy mode is on. */
export function useMaskedText() {
  const { prefs } = usePrefs();
  return (s: string) =>
    prefs.privacyMode ? s.replace(/[−-]?₹\s?[\d,]+(\.\d+)?/g, MASK) : s;
}

/** Whole-rupee amount for inline text, masked in privacy mode. */
export function useMoneyText() {
  const { prefs } = usePrefs();
  return (p: number) =>
    prefs.privacyMode ? MASK : formatPaise(p, { decimals: 'never' });
}

export const DUE_TYPE_LABEL: Record<Due['type'], string> = {
  bill: 'Bill',
  emi: 'EMI',
  card_bill: 'Card bill',
  subscription: 'Subscription',
  payable: 'You owe',
};

export function dueWhen(d: Due): string {
  if (d.overdue) {
    return `Overdue · was due ${formatDayKey(d.due_date)}`;
  }
  if (d.days_left === 0) {
    return 'Due today';
  }
  if (d.days_left === 1) {
    return 'Due tomorrow';
  }
  return `Due ${formatDayKey(d.due_date)} · in ${d.days_left} days`;
}

/** "Estimate" pill + assumptions list. Every projection screen shows this. */
export function AssumptionsCard({
  items,
  title = 'How this is worked out',
}: {
  items: string[];
  title?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  return (
    <Card variant="flat" style={styles.mtL}>
      <View style={styles.rowBetween}>
        <Text style={[type.label, { color: colors.textMuted }]}>{title}</Text>
        <Badge label="Estimate" tone="gold" />
      </View>
      {items.map((a, i) => (
        <View key={i} style={styles.bulletRow} accessible>
          <View style={[styles.bullet, { backgroundColor: colors.gold }]} />
          <Text
            style={[type.caption, styles.flex, { color: colors.textMuted }]}
          >
            {mask(a)}
          </Text>
        </View>
      ))}
    </Card>
  );
}

/** D04: banners for budgets that crossed their alert level or were exceeded. */
export function BudgetAlertBanner({ max = 2 }: { max?: number }) {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mask = useMaskedText();
  const q = useQuery(api => api.getBudgetAlerts(), []);
  const items = (q.data ?? []).slice(0, max);
  if (!items.length) {
    return null;
  }
  return (
    <View style={styles.mtSm}>
      {items.map(a => {
        const over = a.level === 'exceeded';
        return (
          <Pressable
            key={a.budget_id}
            onPress={() => nav.pushInTab('plan', 'Budgets')}
            accessibilityRole="button"
            accessibilityLabel={`Budget alert. ${mask(a.message)}`}
            style={({ pressed }) => [
              styles.banner,
              {
                backgroundColor: over ? colors.moneyOutBg : colors.warningBg,
                borderColor: over ? colors.moneyOut : colors.warning,
              },
              pressed && styles.pressed,
            ]}
          >
            <Icon
              name="alert"
              size={16}
              color={over ? colors.moneyOut : colors.warning}
            />
            <View style={styles.bannerText}>
              <Text
                style={[
                  type.label,
                  { color: over ? colors.moneyOut : colors.warning },
                ]}
              >
                {over ? 'Over budget' : 'Near limit'}
              </Text>
              <Text style={[type.small, { color: colors.text }]}>
                {mask(a.message)}
              </Text>
            </View>
            <Icon name="chevronRight" size={14} color={colors.textMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** D12: next dues (bills, EMIs, card bills, subscriptions, payables). */
export function UpcomingDuesCard({ limit = 4 }: { limit?: number }) {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const q = useQuery(api => api.getUpcomingDues(30), []);
  if (q.loading) {
    return (
      <Card>
        <Skeleton width="70%" />
        <Skeleton width="45%" style={styles.mtSm} />
      </Card>
    );
  }
  if (q.error && !q.data) {
    return (
      <Card>
        <ErrorState error={q.error} onRetry={q.reload} compact />
      </Card>
    );
  }
  const d = q.data!;
  if (!d.items.length) {
    return (
      <Card padded={false} style={styles.listCard}>
        <ListRow
          title="Nothing due in the next 30 days"
          subtitle="Add EMIs, card bills and subscriptions to see them here"
          onPress={() => nav.pushInTab('plan', 'Recurring')}
          chevron
          divider={false}
        />
      </Card>
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {d.items.slice(0, limit).map((x, i, arr) => (
        <ListRow
          key={`${x.id}-${x.due_date}`}
          title={x.name}
          subtitle={`${DUE_TYPE_LABEL[x.type]} · ${dueWhen(x)}`}
          right={
            <View style={styles.right}>
              <AmountText paise={x.amount_paise} size="sm" decimals="never" />
              {x.overdue ? (
                <Badge label="Overdue" tone="out" />
              ) : x.days_left <= 3 ? (
                <Badge label="Soon" tone="warning" />
              ) : null}
            </View>
          }
          onPress={() => nav.pushInTab('plan', 'UpcomingDues')}
          divider={i < arr.length - 1}
        />
      ))}
      <Pressable
        onPress={() => nav.pushInTab('plan', 'UpcomingDues')}
        accessibilityRole="button"
        accessibilityLabel="See all upcoming dues"
        style={styles.footerRow}
      >
        <Text style={[type.caption, { color: colors.textMuted }]}>
          Next 30 days
        </Text>
        <AmountText paise={d.total_paise} size="sm" decimals="never" />
      </Pressable>
    </Card>
  );
}

/** C05: "Suggested: Food (3 past)" with one-tap accept, on the transaction detail screen. */
export function CategorySuggestionChip({ t }: { t: Transaction }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mutate = useMutate();
  const [busy, setBusy] = useState(false);
  const q = useQuery(
    api => api.getCategorySuggestion(t.id),
    [t.id, t.counterparty_raw, t.person_id],
  );
  const s = q.data;
  if (t.category_id || !s || !s.category_id) {
    return null;
  }
  const pct = Math.round(s.confidence * 100);
  return (
    <View
      style={[styles.suggest, { borderColor: colors.hairlineGold }]}
      accessible={false}
    >
      <View style={styles.flex}>
        <Text style={[type.label, { color: colors.gold }]}>Suggested</Text>
        <Text style={[type.bodyStrong, { color: colors.text }]}>
          {s.category_name} ({s.confirmations} past)
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {s.basis} · {pct}% sure
        </Text>
      </View>
      <Button
        label="Accept"
        size="sm"
        loading={busy}
        accessibilityHint={`Sets the category to ${s.category_name}`}
        onPress={async () => {
          setBusy(true);
          await mutate(
            api =>
              api.updateTransaction(t.id, {
                category_id: s.category_id,
                ...(t.kind === 'unclassified'
                  ? { kind: t.direction === 'out' ? 'expense' : 'income' }
                  : {}),
              }),
            { success: `Category set to ${s.category_name}` },
          );
          setBusy(false);
        }}
      />
    </View>
  );
}

/** C05: one-tap accept list for the review inbox. */
export function CategorySuggestionsCard({ ids }: { ids?: string[] }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const mutate = useMutate();
  const q = useQuery(api => api.listCategorySuggestions(), []);
  const only = ids ? new Set(ids) : null;
  const items = (q.data ?? []).filter(x => !only || only.has(x.transaction.id));
  if (!items.length) {
    return null;
  }
  const accept = (list: typeof items) =>
    mutate(
      async api => {
        for (const x of list) {
          await api.updateTransaction(x.transaction.id, {
            category_id: x.suggestion.category_id,
            ...(x.transaction.kind === 'unclassified'
              ? {
                  kind:
                    x.transaction.direction === 'out' ? 'expense' : 'income',
                }
              : {}),
            needs_review: false,
          });
        }
      },
      {
        success: `${list.length} categor${
          list.length === 1 ? 'y' : 'ies'
        } accepted`,
      },
    );
  return (
    <Card variant="gold" style={styles.mbL}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={[type.label, { color: colors.gold }]}>
            Learned from your choices
          </Text>
          <Text style={[type.small, { color: colors.textMuted }]}>
            {items.length} payment{items.length === 1 ? '' : 's'} match
            categories you picked before
          </Text>
        </View>
        {items.length > 1 ? (
          <Button
            label="Accept all"
            size="sm"
            variant="outline"
            onPress={() => accept(items)}
          />
        ) : null}
      </View>
      {items.slice(0, 5).map(x => (
        <View key={x.transaction.id} style={styles.sugRow}>
          <View style={styles.flex}>
            <Text
              style={[type.small, { color: colors.text }]}
              numberOfLines={1}
            >
              {x.transaction.person_name ??
                x.transaction.counterparty_raw ??
                'Payment'}
            </Text>
            <Text style={[type.caption, { color: colors.textMuted }]}>
              Suggested: {x.suggestion.category_name} (
              {x.suggestion.confirmations} past ·{' '}
              {Math.round(x.suggestion.confidence * 100)}%)
            </Text>
          </View>
          <AmountText
            paise={x.transaction.amount_paise}
            direction={x.transaction.direction}
            size="sm"
          />
          <Pressable
            onPress={() => accept([x])}
            accessibilityRole="button"
            accessibilityLabel={`Accept ${x.suggestion.category_name} for ${
              x.transaction.counterparty_raw ?? 'this payment'
            }`}
            style={[styles.acceptBtn, { borderColor: colors.gold }]}
          >
            <Icon name="check" size={14} color={colors.gold} />
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    mtSm: { marginTop: spacing.sm },
    mtL: { marginTop: spacing.lg },
    mbL: { marginBottom: spacing.lg },
    rowBetween: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginTop: spacing.sm,
    },
    bullet: {
      width: 4,
      height: 4,
      borderRadius: 2,
      marginTop: 6,
      marginRight: spacing.sm,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radii.md,
      padding: spacing.md,
      marginBottom: spacing.sm,
    },
    bannerText: { flex: 1, marginHorizontal: spacing.md },
    pressed: { opacity: 0.85 },
    listCard: { paddingHorizontal: spacing.lg },
    right: { alignItems: 'flex-end', gap: 4 },
    footerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
      minHeight: 44,
    },
    suggest: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radii.md,
      backgroundColor: c.goldMuted,
      padding: spacing.md,
      marginVertical: spacing.sm,
      gap: spacing.md,
    },
    sugRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.md,
      gap: spacing.sm,
    },
    acceptBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
