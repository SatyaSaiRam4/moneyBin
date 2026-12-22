import { showAccountChip } from '../../utils/accountChip';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Account, Dashboard, Transaction } from '../../api/types';
import {
  ActionBar,
  AmountText,
  DateGroupHeader,
  HeroCard,
  Icon,
  IconButton,
  IconTile,
  InfoNote,
  ListRow,
  Medal,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
  TxnList,
  TxnRow,
  type IconName,
} from '../../components';
import { monthName } from '../../i18n/format';
import { useNav } from '../../navigation/NavContext';
import { useData } from '../../state/DataContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useQuery } from '../../state/useQuery';
import { radii, spacing, toneColors, type, useStyles, useTheme } from '../../theme';
import type { Palette, ToneName } from '../../theme';
import {
  istDayKey,
  istMonthKey,
  monthRange,
  shiftMonth,
} from '../../utils/date';
import { useMoneyText } from '../insights/widgets';
import { DetectedAccountsCard, bankTitle } from '../settings/TrackingScreens';

const RECENT_MAX = 6;

/**
 * Home, kept light: this month in one card (Got / Paid / Left), four quick actions, a banner only
 * when something needs an answer, then the latest payments grouped by day. Everything else moved
 * to the Reports tab or Settings.
 */
export function HomeScreen() {
  const nav = useNav();
  const [month, setMonth] = useState(istMonthKey());
  const [accountId, setAccountId] = useState<string | null>(null);
  const dash = useQuery(api => api.getDashboard(month), [month]);

  return (
    <>
      <Screen
        title="Money Bin"
        onSearch={() => nav.push('Transactions')}
        toolbarLeft={<MonthSwitcher month={month} setMonth={setMonth} />}
        right={<PrivacyEye />}
        refreshing={dash.refreshing}
        onRefresh={dash.refetch}
      >
        <QueryView query={dash}>
          {d => (
            <HomeBody
              d={d}
              month={month}
              accountId={accountId}
              setAccountId={setAccountId}
            />
          )}
        </QueryView>
        <DemoNote />
      </Screen>
    </>
  );
}

/** Home toolbar LEFT: ‹ December 2026 › (no months in the future). */
function MonthSwitcher({
  month,
  setMonth,
}: {
  month: string;
  setMonth: (m: string) => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const thisMonth = istMonthKey();
  const atEnd = month >= thisMonth;
  return (
    <View style={styles.monthRow}>
      <Pressable
        onPress={() => setMonth(shiftMonth(month, -1))}
        accessibilityRole="button"
        accessibilityLabel={t('h3.prevMonth')}
        style={styles.monthBtn}
        hitSlop={4}
        testID="home-month-prev"
      >
        <Icon name="chevronLeft" size={16} color={colors.text} />
      </Pressable>
      <Text
        style={[styles.monthText, styles.flexShrink]}
        accessibilityRole="header"
        numberOfLines={1}
        testID="home-month"
      >
        {monthName(t, month)}
      </Text>
      <Pressable
        // (never into a month that has not come yet, even if a tap slips through)
        onPress={() => (atEnd ? undefined : setMonth(shiftMonth(month, 1)))}
        disabled={atEnd}
        accessibilityRole="button"
        accessibilityLabel={t('h3.nextMonth')}
        accessibilityState={{ disabled: atEnd }}
        style={[styles.monthBtn, atEnd && styles.dim]}
        hitSlop={4}
        testID="home-month-next"
      >
        <Icon name="chevronRight" size={16} color={colors.text} />
      </Pressable>
    </View>
  );
}

/** Home toolbar RIGHT: the eye that hides / shows every amount. */
function PrivacyEye() {
  const { t, prefs, update } = usePrefs();
  const hidden = prefs.privacyMode;
  return (
    <IconButton
      icon={hidden ? 'eyeOff' : 'eye'}
      onPress={() => update({ privacyMode: !hidden })}
      accessibilityRole="switch"
      accessibilityState={{ checked: hidden }}
      accessibilityLabel={t('home.privacyA11y')}
      testID="home-privacy"
    />
  );
}

function DemoNote() {
  const { api } = useSession();
  const { t } = usePrefs();
  return api?.mode === 'demo' ? (
    <InfoNote tone="gold" text={t('home.demoNote')} />
  ) : null;
}

function HomeBody({
  d,
  month,
  accountId,
  setAccountId,
}: {
  d: Dashboard;
  month: string;
  accountId: string | null;
  setAccountId: (id: string | null) => void;
}) {
  const nav = useNav();
  const { t, prefs } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { hiddenIds } = useData();
  const money = useMoneyText();
  const [picking, setPicking] = useState(false);
  const accounts = useQuery(api => api.listAccounts(), []);
  const questions = useQuery(api => api.listQuestions().catch(() => []), []);
  const pending = questions.data?.length ?? 0;
  const range = monthRange(month);
  // With one bank account picked, the totals and list come from that account's payments only.
  const filtered = useQuery(
    api =>
      accountId
        ? api.listTransactions({ from: range.from, to: range.to, limit: 500 })
        : Promise.resolve(null),
    [accountId, month],
  );

  const chosen: Account | undefined = accounts.data?.find(
    a => a.id === accountId,
  );

  const { got, paid, recent } = useMemo(() => {
    if (accountId && filtered.data) {
      const mine = filtered.data.items.filter(
        x => x.account_id === accountId && x.status === 'success',
      );
      return {
        got: mine
          .filter(x => x.direction === 'in')
          .reduce((n, x) => n + x.amount_paise, 0),
        paid: mine
          .filter(x => x.direction === 'out')
          .reduce((n, x) => n + x.amount_paise, 0),
        recent: filtered.data.items.filter(x => x.account_id === accountId),
      };
    }
    return { got: d.income_paise, paid: d.expense_paise, recent: d.recent };
  }, [accountId, filtered.data, d]);

  const shown = recent.filter(x => !hiddenIds.has(x.id)).slice(0, RECENT_MAX);
  const groups = useMemo(() => {
    const out: { day: string; items: Transaction[] }[] = [];
    for (const x of shown) {
      const day = istDayKey(x.occurred_at);
      const last = out[out.length - 1];
      if (last && last.day === day) {
        last.items.push(x);
      } else {
        out.push({ day, items: [x] });
      }
    }
    return out;
  }, [shown]);

  const left = got - paid;
  const hidden = prefs.privacyMode;
  const summaryA11y = hidden
    ? t('home.summaryHiddenA11y')
    : t('h3.summaryA11y', {
        got: money(got),
        paid: money(paid),
        left: money(left),
      });

  const actions: {
    key: string;
    icon: IconName;
    tone: ToneName;
    label: string;
    onPress: () => void;
    testID: string;
  }[] = [
    {
      key: 'add',
      icon: 'plus',
      tone: 'in',
      label: t('v4.home.add'),
      onPress: () => nav.openAddPayment(),
      testID: 'home-add',
    },
    {
      key: 'owes',
      icon: 'swap',
      tone: 'violet',
      label: t('v4.home.owes'),
      onPress: () => nav.push('Money'),
      testID: 'home-tile-owes',
    },
    {
      // Maya has her own tab, so this tile adds a due instead (no duplicate entry point).
      key: 'addDue',
      icon: 'people',
      tone: 'violet',
      label: t('pl.home.addDue'),
      onPress: () => nav.push('Money', { add: true }),
      testID: 'home-add-due',
    },
  ];

  return (
    <>
      <HeroCard tone="accent" style={styles.summary} testID="home-hero">
        {showAccountChip(accounts.data) ? (
        <View style={styles.monthRow}>
          <View style={styles.flex} />
          {showAccountChip(accounts.data) ? (
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={`${t('h3.pickAccount')}: ${
                chosen ? bankTitle(chosen) : t('h3.allAccounts')
              }`}
              style={styles.chip}
              testID="home-account-chip"
            >
              <Text style={styles.chipText} numberOfLines={1}>
                {chosen ? bankTitle(chosen) : t('h3.allAccounts')}
              </Text>
              <Icon name="chevronDown" size={12} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        ) : null}

        <View accessible accessibilityLabel={summaryA11y} style={styles.hero}>
          <View style={styles.totalLine}>
            <Text style={styles.totalLabel}>{t('v6.home.total')}</Text>
            <AmountText
              paise={got + paid}
              size="md"
              arrow={false}
              decimals="never"
              color={colors.text}
            />
          </View>
          <View style={styles.leftBox}>
            <Text style={styles.leftLabel}>{t('v4.home.left')}</Text>
            <AmountText
              paise={left}
              size="hero"
              showPlus
              arrow={false}
              decimals="never"
              color={colors.text}
              style={styles.heroNum}
            />
          </View>
          <View style={styles.gotPaid}>
            <View
              style={[
                styles.gpCol,
                { backgroundColor: colors.moneyInBg, borderColor: toneColors(colors, 'in').line },
              ]}
            >
              <Text style={[styles.gpLabel, { color: colors.moneyIn }]}>
                ↓ {t('h3.got')}
              </Text>
              <AmountText
                paise={got}
                direction="in"
                size="large"
                arrow={false}
                decimals="never"
              />
            </View>
            <View
              style={[
                styles.gpCol,
                { backgroundColor: colors.moneyOutBg, borderColor: toneColors(colors, 'out').line },
              ]}
            >
              <Text style={[styles.gpLabel, { color: colors.moneyOut }]}>
                ↑ {t('h3.paid')}
              </Text>
              <AmountText
                paise={paid}
                direction="out"
                size="large"
                arrow={false}
                decimals="never"
              />
            </View>
          </View>
        </View>
      </HeroCard>

      <ActionBar items={actions} />

      {pending > 0 ? (
        <Pressable
          onPress={() => nav.push('NeedsAnswer')}
          accessibilityRole="button"
          accessibilityLabel={t(
            pending === 1 ? 'h3.answer.one' : 'h3.answer.other',
            { n: pending },
          )}
          style={styles.banner}
          testID="home-answers"
        >
          <View style={styles.bannerIcon}>
            <IconTile icon="alert" tone="warn" size={28} />
          </View>
          <Text style={[styles.bannerTitle, styles.flex]} numberOfLines={1}>
            {t('v4.home.answer', { n: pending })}
          </Text>
          <Icon name="chevronRight" size={14} color={colors.accent} />
        </Pressable>
      ) : null}

      <DetectedAccountsCard />

      <SectionHeader
        title={t('home.recent')}
        actionLabel={t('common.seeAll')}
        onAction={() => nav.push('Transactions')}
      />
      {groups.length ? (
        groups.map(g => (
          <View key={g.day}>
            <DateGroupHeader dayKey={g.day} />
            <TxnList testID={`home-day-${g.day}`}>
              {g.items.map(x => (
                <TxnRow
                  key={x.id}
                  t={x}
                  onPress={() => nav.push('TransactionDetail', { id: x.id })}
                />
              ))}
            </TxnList>
          </View>
        ))
      ) : filtered.loading && accountId ? null : (
        <PlainEmptyState
          glyph="receipt"
          title={accountId ? t('h3.noneThisMonth') : t('acc.emptyHome')}
          actionLabel={accountId ? undefined : t('home.addPayment')}
          actionGlyph="plus"
          onAction={accountId ? undefined : () => nav.openAddPayment()}
        />
      )}

      <Sheet
        visible={picking}
        onClose={() => setPicking(false)}
        title={t('h3.pickAccount')}
      >
        <ListRow
          title={t('h3.allAccounts')}
          left={<Medal glyph="bank" />}
          right={
            accountId === null ? (
              <Icon name="check" size={18} color={colors.accent} />
            ) : undefined
          }
          onPress={() => {
            setAccountId(null);
            setPicking(false);
          }}
          testID="home-account-all"
        />
        {(accounts.data ?? []).map(a => (
          <ListRow
            key={a.id}
            title={bankTitle(a)}
            subtitle={
              a.masked_suffix ? `•• ${a.masked_suffix}` : a.masked_number
            }
            left={<Medal glyph={a.type === 'cash' ? 'cash' : 'bank'} />}
            right={
              accountId === a.id ? (
                <Icon name="check" size={18} color={colors.accent} />
              ) : undefined
            }
            onPress={() => {
              setAccountId(a.id);
              setPicking(false);
            }}
            testID={`home-account-${a.id}`}
          />
        ))}
      </Sheet>
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    dim: { opacity: 0.4 },
    summary: { paddingVertical: spacing.md },
    hero: { marginTop: 0 },
    heroNum: { fontSize: 48, lineHeight: 54, fontWeight: '700' },
    totalLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 0,
    },
    totalLabel: { ...type.bodyStrong, color: c.textMuted },
    leftBox: { alignItems: 'center', paddingVertical: spacing.sm },
    leftLabel: { ...type.bodyStrong, color: c.textMuted, marginBottom: 2 },
    gotPaid: { flexDirection: 'row', gap: spacing.sm, marginTop: 0 },
    gpCol: {
      flex: 1,
      borderRadius: radii.md,
      borderWidth: 1,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    gpLabel: { ...type.bodyStrong, marginBottom: 2 },
    pills: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radii.pill,
    },
    pillLabel: { ...type.caption, color: c.textMuted },
    monthRow: { flexDirection: 'row', alignItems: 'center' },
    flexShrink: { flexShrink: 1 },
    monthBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    monthText: {
      ...type.bodyStrong,
      color: c.text,
      marginHorizontal: spacing.xs,
    },
    labelLine: { flexDirection: 'row', alignItems: 'center' },
    eye: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: spacing.xs,
    },
    eyeText: { ...type.caption, color: c.accent, fontWeight: '600' },
    cols: { flexDirection: 'row', marginTop: spacing.md },
    col: { flex: 1, paddingRight: spacing.sm },
    labelRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
    colLabel: { ...type.caption, color: c.textMuted, marginBottom: 2 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      gap: spacing.sm,
    },
    chipText: {
      ...type.small,
      color: c.text,
      fontWeight: '600',
      flexShrink: 1,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.card,
      borderWidth: 1,
      borderColor: toneColors(c, 'warn').line,
      backgroundColor: c.warningBg,
    },
    bannerIcon: { marginRight: spacing.md },
    bannerTitle: { ...type.bodyStrong, color: c.warning },
    bannerSub: { ...type.small, color: c.warning, marginTop: 2 },
  });
