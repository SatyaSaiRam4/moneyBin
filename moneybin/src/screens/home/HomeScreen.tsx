import { showAccountChip } from '../../utils/accountChip';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Account, Dashboard, Transaction } from '../../api/types';
import {
  ActionBar,
  AmountText,
  Card,
  DateGroupHeader,
  Icon,
  IconTile,
  InfoNote,
  ListRow,
  Medal,
  PlainEmptyState,
  QueryView,
  Screen,
  SectionHeader,
  Sheet,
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
import { useNameTap } from '../people/openPerson';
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
        refreshing={dash.refreshing}
        onRefresh={dash.refetch}
      >
        <QueryView query={dash}>
          {d => (
            <HomeBody
              d={d}
              month={month}
              setMonth={setMonth}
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
  setMonth,
  accountId,
  setAccountId,
}: {
  d: Dashboard;
  month: string;
  setMonth: (m: string) => void;
  accountId: string | null;
  setAccountId: (id: string | null) => void;
}) {
  const nav = useNav();
  const nameTap = useNameTap();
  const { t, prefs, update } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { hiddenIds } = useData();
  const money = useMoneyText();
  const [picking, setPicking] = useState(false);
  const accounts = useQuery(api => api.listAccounts(), []);
  const questions = useQuery(api => api.listQuestions().catch(() => []), []);
  const pending = questions.data?.length ?? 0;
  const thisMonth = istMonthKey();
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

  const heroTone = toneColors(colors, 'accent');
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
      key: 'maya',
      icon: 'maya',
      tone: 'teal',
      label: t('v4.home.maya'),
      onPress: () => nav.switchTab('maya'),
      testID: 'home-ask',
    },
  ];

  return (
    <>
      <Card style={styles.summary}>
        <View
          pointerEvents="none"
          style={[styles.heroTint, { backgroundColor: heroTone.bg }]}
          testID="home-hero-tint"
        />
        <View style={styles.monthRow}>
          <Pressable
            onPress={() => setMonth(shiftMonth(month, -1))}
            accessibilityRole="button"
            accessibilityLabel={t('h3.prevMonth')}
            style={styles.monthBtn}
            testID="home-month-prev"
          >
            <Icon name="chevronLeft" size={16} color={colors.text} />
          </Pressable>
          <Text style={styles.monthText} accessibilityRole="header">
            {monthName(t, month)}
          </Text>
          <Pressable
            onPress={() => setMonth(shiftMonth(month, 1))}
            disabled={month >= thisMonth}
            accessibilityRole="button"
            accessibilityLabel={t('h3.nextMonth')}
            accessibilityState={{ disabled: month >= thisMonth }}
            style={[styles.monthBtn, month >= thisMonth && styles.dim]}
            testID="home-month-next"
          >
            <Icon name="chevronRight" size={16} color={colors.text} />
          </Pressable>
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
          <Pressable
            onPress={() => update({ privacyMode: !hidden })}
            accessibilityRole="switch"
            accessibilityLabel={t('home.privacyA11y')}
            accessibilityState={{ checked: hidden }}
            style={[
              styles.eye,
              { backgroundColor: heroTone.deep, borderColor: heroTone.line },
            ]}
            testID="home-privacy"
          >
            <Icon
              name={hidden ? 'eyeOff' : 'eye'}
              size={26}
              color={heroTone.fg}
            />
          </Pressable>
        </View>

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
            <View style={[styles.gpCol, { backgroundColor: colors.moneyInBg }]}>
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
              style={[styles.gpCol, { backgroundColor: colors.moneyOutBg }]}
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
      </Card>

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
            <IconTile icon="alert" tone="warn" size={32} />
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
            {g.items.map(x => (
              <TxnRow
                key={x.id}
                t={x}
                onPress={() => nav.push('TransactionDetail', { id: x.id })}
                onPressName={nameTap(x)}
              />
            ))}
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
    summary: { paddingVertical: spacing.lg, overflow: 'hidden' },
    heroTint: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      height: 150,
      borderBottomLeftRadius: 60,
      borderBottomRightRadius: 60,
      opacity: 0.7,
    },
    hero: { marginTop: spacing.sm },
    heroNum: { fontSize: 56, lineHeight: 64, fontWeight: '700' },
    totalLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: spacing.sm,
    },
    totalLabel: { ...type.bodyStrong, color: c.textMuted },
    leftBox: { alignItems: 'center', paddingVertical: spacing.md },
    leftLabel: { ...type.bodyStrong, color: c.textMuted, marginBottom: 2 },
    gotPaid: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
    gpCol: {
      flex: 1,
      borderRadius: radii.lg,
      paddingVertical: spacing.md,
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
    monthBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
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
      width: 44,
      height: 44,
      borderRadius: 22,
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
      minHeight: 44,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      backgroundColor: c.surface2,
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
      minHeight: 52,
      marginTop: spacing.lg,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.lg,
      backgroundColor: c.warningBg,
    },
    bannerIcon: { marginRight: spacing.md },
    bannerTitle: { ...type.bodyStrong, color: c.warning },
    bannerSub: { ...type.small, color: c.warning, marginTop: 2 },
  });
