/**
 * Small insight widgets reused on Home, Plan, transaction detail and the review inbox.
 */
import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextProps,
} from 'react-native';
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
import type { StringKey, Vars } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs, useT } from '../../state/PrefsContext';
import { useMutate, useQuery } from '../../state/useQuery';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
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

/**
 * Whole-rupee amount as plain text (masked in privacy mode, also in the spoken label).
 * Use inside sentences: "You spent <MoneyText paise={x} /> more".
 */
export function MoneyText({
  paise,
  ...rest
}: { paise: number } & Omit<TextProps, 'children'>) {
  const money = useMoneyText();
  return <Text {...rest}>{money(paise)}</Text>;
}

type TFn = (key: StringKey, vars?: Vars) => string;

const DUE_KEY: Record<Due['type'], StringKey> = {
  bill: 'ins.due.bill',
  emi: 'ins.due.emi',
  card_bill: 'ins.due.card_bill',
  subscription: 'ins.due.subscription',
  payable: 'ins.due.payable',
};

/** Plain-words name of a due type ("EMI (loan instalment)"), in the user's language. */
export function dueTypeLabel(t: TFn, kind: Due['type']): string {
  return t(DUE_KEY[kind]);
}

export const DUE_TYPE_LABEL: Record<Due['type'], string> = {
  bill: 'Bill',
  emi: 'EMI',
  card_bill: 'Card bill',
  subscription: 'Subscription',
  payable: 'You owe',
};

/** "Due tomorrow", "Late · was due 3 Dec". Pass `t` for the user's language. */
export function dueWhen(d: Due, t?: TFn): string {
  if (t) {
    if (d.overdue) {
      return t('ins.due.overdue', { date: formatDayKey(d.due_date) });
    }
    if (d.days_left === 0) {
      return t('ins.due.today');
    }
    if (d.days_left === 1) {
      return t('ins.due.tomorrow');
    }
    return t('ins.due.inDays', {
      date: formatDayKey(d.due_date),
      n: d.days_left,
    });
  }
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
  title,
}: {
  items: string[];
  title?: string;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const mask = useMaskedText();
  return (
    <Card variant="flat" style={styles.mtL}>
      <View style={styles.rowBetween}>
        <Text style={[type.label, styles.flex, { color: colors.textMuted }]}>
          {title ?? t('ins.howWorked')}
        </Text>
        <Badge label={t('ins.estimate')} tone="gold" />
      </View>
      {items.map((a, i) => (
        <View key={i} style={styles.bulletRow} accessible>
          <View style={[styles.bullet, { backgroundColor: colors.gold }]} />
          <Text style={[type.body, styles.flex, { color: colors.textMuted }]}>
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
  const t = useT();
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
        const head = over ? t('ins.alert.over') : t('ins.alert.near');
        return (
          <Pressable
            key={a.budget_id}
            onPress={() => nav.pushInTab('plan', 'Budgets')}
            accessibilityRole="button"
            accessibilityLabel={`${head}. ${t('ins.alert.a11y', {
              message: mask(a.message),
            })}`}
            accessibilityHint={t('ins.alert.hint')}
            style={({ pressed }) => [
              styles.banner,
              {
                backgroundColor: over ? colors.moneyOutBg : colors.warningBg,
                borderColor: over ? colors.moneyOut : colors.warning,
              },
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.bannerText}>
              <Text
                style={[
                  type.bodyStrong,
                  { color: over ? colors.moneyOut : colors.warning },
                ]}
              >
                {head}
              </Text>
              <Text style={[type.body, { color: colors.text }]}>
                {mask(a.message)}
              </Text>
            </View>
            <Icon name="chevronRight" size={16} color={colors.textMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** "⚠ Late" / "⏰ Soon" with words, never colour alone. */
export function DueBadge({ x }: { x: Due }) {
  const t = useT();
  if (x.overdue) {
    return <Badge label={t('ins.badge.overdue')} tone="out" />;
  }
  if (x.days_left <= 3) {
    return <Badge label={t('ins.badge.soon')} tone="warning" />;
  }
  return null;
}

/** D12: next dues (bills, EMIs, card bills, subscriptions, payables). */
export function UpcomingDuesCard({ limit = 4 }: { limit?: number }) {
  const nav = useNav();
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const money = useMoneyText();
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
          title={t('ins.dues.none')}
          subtitle={t('ins.dues.noneSub')}
          onPress={() => nav.pushInTab('plan', 'Recurring')}
          chevron
          divider={false}
        />
      </Card>
    );
  }
  return (
    <Card padded={false} style={styles.listCard}>
      {d.items.slice(0, limit).map((x, i, arr) => {
        const when = dueWhen(x, t);
        const kind = dueTypeLabel(t, x.type);
        return (
          <ListRow
            key={`${x.id}-${x.due_date}`}
            title={x.name}
            subtitle={`${kind} · ${when}`}
            accessibilityLabel={t('ins.dues.rowA11y', {
              name: x.name,
              type: kind,
              when,
              amount: money(x.amount_paise),
            })}
            right={
              <View style={styles.right}>
                <AmountText paise={x.amount_paise} size="sm" decimals="never" />
                <DueBadge x={x} />
              </View>
            }
            onPress={() => nav.pushInTab('plan', 'UpcomingDues')}
            divider={i < arr.length - 1}
          />
        );
      })}
      <Pressable
        onPress={() => nav.pushInTab('plan', 'UpcomingDues')}
        accessibilityRole="button"
        accessibilityLabel={t('ins.dues.seeAll', {
          amount: money(d.total_paise),
        })}
        style={styles.footerRow}
      >
        <Text style={[type.body, styles.flex, { color: colors.textMuted }]}>
          {t('ins.dues.next30')}
        </Text>
        <AmountText paise={d.total_paise} size="sm" decimals="never" />
      </Pressable>
    </Card>
  );
}

/** C05: "Suggested: Food (3 past)" with one-tap accept, on the transaction detail screen. */
export function CategorySuggestionChip({ t: txn }: { t: Transaction }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const mutate = useMutate();
  const [busy, setBusy] = useState(false);
  const q = useQuery(
    api => api.getCategorySuggestion(txn.id),
    [txn.id, txn.counterparty_raw, txn.person_id],
  );
  const s = q.data;
  if (txn.category_id || !s || !s.category_id) {
    return null;
  }
  const pct = Math.round(s.confidence * 100);
  return (
    <View
      style={[styles.suggest, { borderColor: colors.hairlineGold }]}
      accessible={false}
    >
      <View style={styles.flex}>
        <Text style={[type.label, { color: colors.gold }]}>
          {t('ins.sug.title')}
        </Text>
        <Text style={[type.bodyStrong, { color: colors.text }]}>
          {t('ins.sug.line', {
            name: s.category_name ?? '',
            n: s.confirmations,
          })}
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {t('ins.sug.sure', { basis: s.basis ?? '', pct })}
        </Text>
      </View>
      <Button
        label={t('ins.sug.accept')}
        size="sm"
        loading={busy}
        accessibilityHint={t('ins.sug.acceptHint', {
          name: s.category_name ?? '',
        })}
        onPress={async () => {
          setBusy(true);
          await mutate(
            api =>
              api.updateTransaction(txn.id, {
                category_id: s.category_id,
                ...(txn.kind === 'unclassified'
                  ? { kind: txn.direction === 'out' ? 'expense' : 'income' }
                  : {}),
              }),
            { success: t('ins.sug.done', { name: s.category_name ?? '' }) },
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
  const t = useT();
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
        success: t(
          list.length === 1 ? 'ins.sugs.done.one' : 'ins.sugs.done.other',
          { n: list.length },
        ),
      },
    );
  return (
    <Card variant="gold" style={styles.mbL}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={[type.bodyStrong, { color: colors.gold }]}>
            {t('ins.sugs.title')}
          </Text>
          <Text style={[type.body, { color: colors.textMuted }]}>
            {t(items.length === 1 ? 'ins.sugs.sub.one' : 'ins.sugs.sub.other', {
              n: items.length,
            })}
          </Text>
        </View>
        {items.length > 1 ? (
          <Button
            label={t('ins.sugs.acceptAll')}
            size="sm"
            variant="outline"
            onPress={() => accept(items)}
          />
        ) : null}
      </View>
      {items.slice(0, 5).map(x => {
        const name =
          x.transaction.person_name ??
          x.transaction.counterparty_raw ??
          t('ins.payment');
        return (
          <View key={x.transaction.id} style={styles.sugRow}>
            <View style={styles.flex}>
              <Text
                style={[type.body, { color: colors.text }]}
                numberOfLines={2}
              >
                {name}
              </Text>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t('ins.sugs.rowLine', {
                  name: x.suggestion.category_name ?? '',
                  n: x.suggestion.confirmations,
                  pct: Math.round(x.suggestion.confidence * 100),
                })}
              </Text>
              <AmountText
                paise={x.transaction.amount_paise}
                direction={x.transaction.direction}
                size="sm"
              />
            </View>
            <Pressable
              onPress={() => accept([x])}
              accessibilityRole="button"
              accessibilityLabel={t('ins.sugs.rowA11y', {
                cat: x.suggestion.category_name ?? '',
                name,
              })}
              style={({ pressed }) => [
                styles.acceptBtn,
                { borderColor: colors.gold },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[type.bodyStrong, { color: colors.gold }]}>
                {t('ins.sugs.rowAccept')}
              </Text>
            </Pressable>
          </View>
        );
      })}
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
      minHeight: MIN_TOUCH,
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
      minHeight: MIN_TOUCH,
      minWidth: MIN_TOUCH,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
