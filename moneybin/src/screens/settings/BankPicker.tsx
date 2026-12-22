/**
 * "Banks you use": search, pick several, see each bank's OUTGOING and INCOMING SMS-alert limit, when it starts and
 * how sure we are (Verified / RBI rule / Not confirmed). Used by onboarding and Settings → Tracking → Banks.
 * A limit only says when a bank is expected to send an SMS; nothing is ever dropped because of it.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BankPolicy, BankPolicySet } from '../../api/bankTypes';
import {
  Avatar,
  Badge,
  EmptyState,
  Icon,
  IconTile,
  SearchBar,
  Tag,
} from '../../components';
import type { TFunction } from '../../i18n';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import {
  BUNDLED_POLICIES,
  isActive,
  loadPolicies,
  loadSelectedIds,
  searchBanks,
  todayKey,
} from '../../services/bankPolicy';
import { radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { formatPaise } from '../../utils/money';

const MONTH_KEYS = [
  'ui.month.1',
  'ui.month.2',
  'ui.month.3',
  'ui.month.4',
  'ui.month.5',
  'ui.month.6',
  'ui.month.7',
  'ui.month.8',
  'ui.month.9',
  'ui.month.10',
  'ui.month.11',
  'ui.month.12',
] as const;

/** "1 January 2027" in the user's language. */
export function dateLabel(t: TFunction, iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${t(MONTH_KEYS[m - 1])} ${y}`;
}

/** "From 1 January 2027" / "Since …" / "Start date not confirmed": an upcoming rule is never worded as active. */
export function startLabel(
  t: TFunction,
  p: Pick<BankPolicy, 'effective_date'>,
  today: string = todayKey(),
): string {
  if (!p.effective_date) {
    return t('cov.dateUnknown');
  }
  return t(isActive(p, today) ? 'cov.since' : 'cov.from', {
    date: dateLabel(t, p.effective_date),
  });
}

/** Product names (Debit / Credit / UPI / Card) in the user's language. */
export function productName(t: TFunction, product: string): string {
  switch (product) {
    case 'debit':
      return t('cov.prod.debit');
    case 'credit':
      return t('cov.prod.credit');
    case 'upi':
      return t('cov.prod.upi');
    case 'card':
      return t('cov.prod.card');
    default:
      return product.toUpperCase();
  }
}

const money = (paise: number) => formatPaise(paise, { decimals: 'auto' });

/** Which products the limit is about: "UPI only", or "Debit: above ₹200 · Credit: above ₹500". */
export function productLine(t: TFunction, p: BankPolicy): string | null {
  if (!p.products.length) {
    return null;
  }
  if (p.products.length === 1) {
    return t('cov.only', { p: productName(t, p.products[0].product) });
  }
  return p.products
    .map(x =>
      t('cov.prodLine', {
        p: productName(t, x.product),
        amt: money(Math.max(x.out_threshold_paise, x.in_threshold_paise)),
      }),
    )
    .join(' · ');
}

export function statusBadge(t: TFunction, p: BankPolicy) {
  const tone =
    p.status === 'verified'
      ? 'in'
      : p.status === 'rbi_fallback'
      ? 'neutral'
      : 'warning';
  const label =
    p.status === 'verified'
      ? t('cov.badge.verified')
      : p.status === 'rbi_fallback'
      ? t('cov.badge.rbi')
      : t('cov.badge.unconfirmed');
  return (
    <Badge
      label={label}
      tone={tone}
      icon={p.status === 'verified' ? 'check' : undefined}
    />
  );
}

/** A bank's two limits side by side: money OUT (red) and money IN (green), then when it starts and what to do. */
export function LimitLines({ bank }: { bank: BankPolicy }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const prod = productLine(t, bank);
  return (
    <View>
      <View style={styles.limits}>
        <View style={[styles.limit, { backgroundColor: colors.moneyOutBg }]}>
          <Icon name="arrowUp" size={14} color={colors.moneyOut} />
          <View style={styles.limitText}>
            <Text style={[styles.limitLabel, { color: colors.moneyOut }]}>
              {t('cov2.out')}
            </Text>
            <Text style={styles.limitValue}>
              {t('cov2.above', { amt: money(bank.out_threshold_paise) })}
            </Text>
          </View>
        </View>
        <View style={[styles.limit, { backgroundColor: colors.moneyInBg }]}>
          <Icon name="arrowDown" size={14} color={colors.moneyIn} />
          <View style={styles.limitText}>
            <Text style={[styles.limitLabel, { color: colors.moneyIn }]}>
              {t('cov2.in')}
            </Text>
            <Text style={styles.limitValue}>
              {t('cov2.above', { amt: money(bank.in_threshold_paise) })}
            </Text>
          </View>
        </View>
      </View>
      {prod ? <Text style={styles.faint}>{prod}</Text> : null}
      <Text style={styles.faint}>
        {startLabel(t, bank)}
        {bank.status === 'rbi_fallback' ? ` · ${t('cov.rbiNote')}` : ''}
      </Text>
      <View style={styles.manual}>
        <Icon name="plus" size={12} color={colors.accent} />
        <Text style={[styles.manualText, { color: colors.accent }]}>
          {t('cov2.manual')}
        </Text>
      </View>
    </View>
  );
}

/** Policies (server → cache → bundled) and the saved picks for the signed-in profile. */
export function useBankChoices() {
  const { api, session } = useSession();
  const userId = session?.mode === 'real' ? session.user.id : 'demo';
  const [set, setSet] = useState<BankPolicySet>(BUNDLED_POLICIES);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const p = await loadPolicies(api ?? null);
      const ids = await loadSelectedIds(api ?? null, userId);
      if (alive) {
        setSet(p.set);
        setOffline(
          p.source !== 'server' &&
            !!api &&
            api.mode === 'real' &&
            p.source === 'bundled',
        );
        setSelected(ids);
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [api, userId]);
  return {
    api: api ?? null,
    userId,
    set,
    offline,
    selected,
    setSelected,
    ready,
  };
}

/** How many search results are listed at once; more than this asks the user to type a little more. */
export const MAX_BANK_RESULTS = 8;

/** A bank already chosen: name, its Out / In limit pills, and a remove button. */
function PickedRow({
  bank,
  divider,
  onRemove,
}: {
  bank: BankPolicy;
  divider: boolean;
  onRemove: () => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <View
      style={[styles.pickedRow, divider && styles.divider]}
      testID={`picked-${bank.id}`}
    >
      <IconTile icon="bank" tone="slate" />
      <View style={styles.mid}>
        <Text style={styles.name} numberOfLines={2}>
          {bank.name}
        </Text>
        <View style={styles.pills}>
          <Tag
            tone="out"
            icon="arrowUp"
            label={`${t('cov2.out')} ${money(bank.out_threshold_paise)}`}
          />
          <Tag
            tone="in"
            icon="arrowDown"
            label={`${t('cov2.in')} ${money(bank.in_threshold_paise)}`}
          />
        </View>
      </View>
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={t('v6s.bank.remove', { bank: bank.name })}
        hitSlop={8}
        style={styles.remove}
        testID={`remove-${bank.id}`}
      >
        <Icon name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

export function BankPicker({
  banks,
  selected,
  onChange,
}: {
  banks: BankPolicy[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [q, setQ] = useState('');
  const typed = q.trim().length > 0;
  // Nothing is listed until the user types: showing every bank at once was noisy.
  const matches = useMemo(
    () => (typed ? searchBanks(banks, q) : []),
    [banks, q, typed],
  );
  const shown = matches.slice(0, MAX_BANK_RESULTS);
  const picked = useMemo(
    () => banks.filter(b => selected.includes(b.id)),
    [banks, selected],
  );
  const toggle = useCallback(
    (id: string) =>
      onChange(
        selected.includes(id)
          ? selected.filter(x => x !== id)
          : [...selected, id],
      ),
    [onChange, selected],
  );
  return (
    <View>
      <SearchBar
        value={q}
        onChangeText={setQ}
        placeholder={t('cov.search')}
        testID="bank-search"
      />
      {!typed ? (
        <Text style={styles.hint} testID="bank-hint">
          {t('v6s.bank.hint')}
        </Text>
      ) : null}
      {typed ? (
        matches.length === 0 ? (
          <EmptyState icon="bank" title={t('cov.noMatch')} />
        ) : (
          <View style={styles.card} testID="bank-results">
            {shown.map((b, i) => {
              const on = selected.includes(b.id);
              return (
                <Pressable
                  key={b.id}
                  onPress={() => toggle(b.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={b.name}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && styles.divider,
                    pressed && styles.pressed,
                  ]}
                  testID={`bank-${b.id}`}
                >
                  <Avatar name={b.short_names[0] ?? b.name} size={40} />
                  <View style={styles.mid}>
                    <Text style={styles.name} numberOfLines={2}>
                      {b.name}
                    </Text>
                    <LimitLines bank={b} />
                  </View>
                  <View style={styles.right}>
                    {statusBadge(t, b)}
                    <Icon
                      name={on ? 'checkboxOn' : 'checkbox'}
                      size={24}
                      color={on ? colors.accent : colors.textMuted}
                      style={styles.check}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )
      ) : null}
      {typed && matches.length > shown.length ? (
        <Text style={styles.hint} testID="bank-more">
          {t('v6s.bank.more')}
        </Text>
      ) : null}

      <Text style={styles.sectionTitle}>{t('v6s.bank.yours')}</Text>
      {picked.length ? (
        <View style={styles.card} testID="bank-chips">
          {picked.map((b, i) => (
            <PickedRow
              key={b.id}
              bank={b}
              divider={i > 0}
              onRemove={() => toggle(b.id)}
            />
          ))}
        </View>
      ) : (
        <View style={styles.empty} testID="bank-empty">
          <IconTile icon="bank" tone="slate" />
          <Text style={styles.emptyTitle}>{t('v6s.bank.emptyTitle')}</Text>
          <Text style={styles.emptyBody}>{t('v6s.bank.emptyBody')}</Text>
        </View>
      )}
      <Text style={styles.note}>{t('cov.small')}</Text>
      <Text style={styles.note}>{t('cov.rbiExplain')}</Text>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    hint: { ...type.caption, color: c.textMuted, marginTop: spacing.md },
    sectionTitle: {
      ...type.bodyStrong,
      color: c.text,
      marginTop: spacing.xl,
    },
    pickedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    remove: { padding: spacing.sm },
    empty: {
      alignItems: 'center',
      marginTop: spacing.md,
      paddingVertical: spacing.xxl,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      backgroundColor: c.surface2,
      gap: spacing.sm,
    },
    emptyTitle: { ...type.bodyStrong, color: c.text },
    emptyBody: { ...type.caption, color: c.textMuted, textAlign: 'center' },
    card: {
      marginTop: spacing.md,
      backgroundColor: c.surface,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      overflow: 'hidden',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      minHeight: 72,
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    pressed: { opacity: 0.7 },
    mid: { flex: 1, marginHorizontal: spacing.md },
    right: { alignItems: 'flex-end' },
    check: { marginTop: spacing.sm },
    name: { ...type.bodyStrong, color: c.text, marginBottom: spacing.xxs },
    limits: { flexDirection: 'row', gap: spacing.sm },
    limit: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      borderRadius: radii.lg,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.sm,
    },
    limitText: { flex: 1 },
    limitLabel: { ...type.caption, fontWeight: '700' },
    limitValue: { ...type.small, color: c.text },
    manual: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    manualText: { ...type.caption, fontWeight: '600' },
    faint: { ...type.caption, color: c.textMuted, marginTop: spacing.xxs },
    note: { ...type.caption, color: c.textMuted, marginTop: spacing.md },
  });
