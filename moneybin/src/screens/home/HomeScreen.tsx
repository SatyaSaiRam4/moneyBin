import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Dashboard } from '../../api/types';
import {
  ActionTile,
  AmountText,
  BarChart,
  BigActionButton,
  BreakdownList,
  Card,
  EmptyState,
  Icon,
  InfoNote,
  MoreOptions,
  PlainEmptyState,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
  TileGrid,
  TxnRow,
} from '../../components';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { useData } from '../../state/DataContext';
import { useQuery } from '../../state/useQuery';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';
import type { StringKey } from '../../i18n';
import { greetingText, longToday, monthName, relTime } from '../../i18n/format';
import { istDayKey, istMonthKey } from '../../utils/date';
import {
  BudgetAlertBanner,
  UpcomingDuesCard,
  useMoneyText,
} from '../insights/widgets';
import { AppHeaderBar } from '../people/AppHeaderBar';
import { DetectedAccountsCard } from '../settings/TrackingScreens';
import { useCaptureStatus } from '../shared/hooks';
import { usePendingSyncCount } from '../../services/useOfflineSync';
import { HomeCartCard } from '../cart/HomeCartCard';

/**
 * Home = "What do you want to do?": this month in one sentence, one big "Add a payment" button,
 * big labelled tiles for the main jobs, then the budget and recent payments. Everything that was
 * on Home before is still here; the charts and record checks sit behind "See more".
 */
export function HomeScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const styles = useStyles(makeStyles);
  const month = istMonthKey();
  const dash = useQuery(api => api.getDashboard(month), [month]);
  const me = useQuery(api => api.getMe(), []);
  const name = me.data?.profile.display_name;
  const eyebrow = longToday(t);
  const hidden = prefs.privacyMode;

  return (
    <Screen
      topBar={<AppHeaderBar />}
      eyebrow={eyebrow}
      title={`${greetingText(t)}${name ? `, ${name}` : ''}`}
      subtitle={t('home.sub')}
      guide={{
        key: 'home',
        // don't pop the guide over the Add payment flow opened from onboarding
        autoOpen: !nav.addPayment,
        steps: [
          { glyph: '✍️', text: t('home.guide.1') },
          { glyph: '👆', text: t('home.guide.2') },
          { glyph: '🙈', text: t('home.guide.3') },
        ],
      }}
      refreshing={dash.refreshing}
      onRefresh={dash.refetch}
      right={
        <Pressable
          onPress={() => update({ privacyMode: !hidden })}
          accessibilityRole="switch"
          accessibilityLabel={t('home.privacyA11y')}
          accessibilityState={{ checked: hidden }}
          style={({ pressed }) => [
            styles.privacy,
            hidden && styles.privacyOn,
            pressed && styles.pressed,
          ]}
          testID="home-privacy"
        >
          <Text style={styles.privacyGlyph} allowFontScaling={false}>
            {hidden ? '👁' : '🙈'}
          </Text>
          <Text style={styles.privacyText}>
            {hidden ? t('home.showAmounts') : t('home.hideAmounts')}
          </Text>
        </Pressable>
      }
    >
      <QueryView query={dash}>
        {d => <HomeBody d={d} month={month} />}
      </QueryView>
    </Screen>
  );
}

function HomeBody({ d, month }: { d: Dashboard; month: string }) {
  const nav = useNav();
  const { t, prefs } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { hiddenIds } = useData();
  const { api } = useSession();
  const capture = useCaptureStatus();
  const health = useQuery(a => a.getTransactionHealth(), []);
  const pendingSync = usePendingSyncCount();
  const money = useMoneyText();
  const today = istDayKey(new Date());

  const budgetTotal = d.budget_total_paise;
  const spentRatio = budgetTotal ? d.budget_spent_paise / budgetTotal : 0;
  const remaining = d.budget_remaining_paise ?? 0;
  const recent = d.recent.filter(x => !hiddenIds.has(x.id));
  const summaryA11y = prefs.privacyMode
    ? t('home.summaryHiddenA11y')
    : t('home.summaryA11y', {
        spent: money(d.expense_paise),
        got: money(d.income_paise),
        left: money(d.cash_flow_paise),
      });

  return (
    <>
      {/* This month in one sentence */}
      <Card variant="gold" style={styles.hero}>
        <View accessible accessibilityLabel={summaryA11y}>
          <Text style={styles.label}>
            {t('home.monthTitle', { month: monthName(t, month) })}
          </Text>
          <Text style={styles.lead}>{t('home.youSpent')}</Text>
          <AmountText
            paise={d.expense_paise}
            size="hero"
            arrow={false}
            decimals="never"
            color={colors.text}
          />
          <View style={styles.heroRow}>
            <Text style={styles.heroKey}>{t('home.youReceived')}</Text>
            <AmountText
              paise={d.income_paise}
              direction="in"
              size="md"
              decimals="never"
            />
          </View>
          <View style={styles.heroRow}>
            <Text style={styles.heroKey}>{t('home.leftOver')}</Text>
            <AmountText
              paise={d.cash_flow_paise}
              size="md"
              showPlus
              arrow={false}
              decimals="never"
              color={colors.text}
            />
          </View>
          <Text style={styles.caption}>{t('home.confirmedOnly')}</Text>
        </View>
      </Card>

      {/* The one main action */}
      <BigActionButton
        label={t('home.addPayment')}
        hint={t('home.addHint')}
        icon="plus"
        onPress={() => nav.openAddPayment()}
        testID="home-add"
        style={styles.mainAction}
      />

      {/* Phase 1A: a bank account found from SMS — asked once */}
      <DetectedAccountsCard />

      {/* The main jobs */}
      <SectionHeader title={t('home.whatToDo')} />
      <TileGrid>
        <HomeCartCard />
        <ActionTile
          glyph="🤝"
          title={t('home.tile.owes')}
          subtitle={t('home.tile.owesSub', {
            in: money(d.receivable_paise),
            out: money(d.payable_paise),
          })}
          onPress={() => nav.push('Money')}
          testID="home-tile-owes"
        />
        <ActionTile
          glyph="📊"
          title={t('home.tile.where')}
          subtitle={t('home.tile.whereSub')}
          onPress={() => nav.pushInTab('plan', 'Reports')}
          testID="home-tile-where"
        />
        <ActionTile
          glyph="🎙"
          title={t('home.tile.ask')}
          subtitle={t('home.tile.askSub')}
          onPress={() => nav.push('Maya', { source: 'tap' })}
          testID="home-ask"
        />
        <ActionTile
          glyph="📋"
          title={t('home.tile.all')}
          subtitle={t('home.tile.allSub')}
          onPress={() => nav.switchTab('transactions')}
          testID="home-tile-all"
        />
        <ActionTile
          glyph="✅"
          title={t('home.tile.check')}
          subtitle={
            d.review_count > 0
              ? t(
                  d.review_count === 1
                    ? 'home.tile.checkSub.one'
                    : 'home.tile.checkSub.other',
                  { n: d.review_count },
                )
              : t('home.tile.checkOk')
          }
          highlight={d.review_count > 0}
          onPress={() => nav.push('Review')}
          testID="home-tile-check"
        />
      </TileGrid>

      <BudgetAlertBanner />

      {/* Budget in words */}
      <SectionHeader title={t('home.budgetTitle')} />
      <Card
        style={styles.budgetCard}
        onPress={() => nav.pushInTab('plan', 'Budgets')}
        accessibilityLabel={`${t('home.budgetTitle')}. ${
          budgetTotal
            ? remaining < 0
              ? t('home.budgetOver', {
                  over: money(-remaining),
                  total: money(budgetTotal),
                })
              : t('home.budgetLeft', {
                  left: money(remaining),
                  total: money(budgetTotal),
                })
            : t('home.budgetNone')
        }`}
      >
        <ProgressRing
          size={84}
          thickness={7}
          progress={budgetTotal ? spentRatio : 0}
          color={
            spentRatio > 1
              ? colors.moneyOut
              : spentRatio > 0.8
              ? colors.warning
              : colors.gold
          }
          accessibilityLabel={
            budgetTotal
              ? t('home.budgetA11y', { pct: Math.round(spentRatio * 100) })
              : t('home.noBudgetSet')
          }
        >
          <Text style={styles.ringPct} maxFontSizeMultiplier={1.2}>
            {budgetTotal ? `${Math.round(spentRatio * 100)}%` : '—'}
          </Text>
        </ProgressRing>
        <View style={styles.budgetText}>
          <Text style={styles.budgetLine}>
            {budgetTotal
              ? remaining < 0
                ? t('home.budgetOver', {
                    over: money(-remaining),
                    total: money(budgetTotal),
                  })
                : t('home.budgetLeft', {
                    left: money(remaining),
                    total: money(budgetTotal),
                  })
              : t('home.budgetNone')}
          </Text>
          <Text style={styles.tapHint}>{t('home.budgetTap')}</Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textMuted} />
      </Card>

      {/* Recent */}
      <SectionHeader
        title={t('home.recent')}
        actionLabel={t('common.seeAll')}
        onAction={() => nav.switchTab('transactions')}
      />
      {recent.length ? (
        <Card padded={false} style={styles.listCard}>
          {recent.map(x => (
            <TxnRow
              key={x.id}
              t={x}
              onPress={() => nav.push('TransactionDetail', { id: x.id })}
            />
          ))}
        </Card>
      ) : (
        <Card>
          <PlainEmptyState
            glyph="🧾"
            title={t('home.noPayments')}
            body={t('home.noPaymentsBody')}
            actionLabel={t('home.addPayment')}
            actionGlyph="＋"
            onAction={() => nav.openAddPayment()}
          />
        </Card>
      )}

      {/* Less-used things: still here, one tap away */}
      <MoreOptions
        label={t('home.seeMore')}
        openLabel={t('home.seeLess')}
        testID="home-see-more"
      >
        <SectionHeader
          title={t('home.dues')}
          actionLabel={t('home.forecast')}
          onAction={() => nav.pushInTab('plan', 'Forecast')}
        />
        <UpcomingDuesCard limit={3} />

        <SectionHeader title={t('home.dailySpend')} />
        <Card>
          {d.daily_spend.some(x => x.total_paise > 0) ? (
            <BarChart
              data={d.daily_spend.map(x => ({
                key: x.date,
                label: String(Number(x.date.slice(8))),
                value: x.total_paise,
              }))}
              highlightKey={today}
            />
          ) : (
            <EmptyState
              compact
              icon="plan"
              title={t('home.noSpending')}
              body={t('home.noSpendingBody')}
            />
          )}
        </Card>

        <SectionHeader
          title={t('home.topCategories')}
          actionLabel={t('home.reports')}
          onAction={() => nav.pushInTab('plan', 'Reports')}
        />
        <Card>
          {d.top_categories.length ? (
            <BreakdownList
              rows={d.top_categories.map(c => ({
                key: c.category_id ?? c.name,
                label: c.name,
                value: c.total_paise,
              }))}
            />
          ) : (
            <EmptyState compact icon="plan" title={t('home.noCategories')} />
          )}
        </Card>

        <SectionHeader title={t('home.accuracy')} />
        <Card padded={false}>
          <AccuracyRow
            label={
              d.review_count > 0
                ? t(
                    d.review_count === 1
                      ? 'home.toReview.one'
                      : 'home.toReview.other',
                    { n: d.review_count },
                  )
                : t('home.nothingToReview')
            }
            detail={
              d.review_count > 0 ? t('home.reviewDetail') : t('home.complete')
            }
            tone={d.review_count > 0 ? 'warning' : 'ok'}
            onPress={() => nav.push('Review')}
          />
          <AccuracyRow
            label={
              health.data
                ? t('home.healthScore', {
                    score: health.data.score,
                    grade: t(`health.grade.${health.data.grade}` as StringKey),
                  })
                : t('home.health')
            }
            detail={t('home.healthDetail')}
            tone={!health.data || health.data.score >= 75 ? 'ok' : 'warning'}
            onPress={() => nav.push('Health')}
          />
          {pendingSync > 0 ? (
            <AccuracyRow
              label={t(
                pendingSync === 1
                  ? 'home.pendingSync.one'
                  : 'home.pendingSync.other',
                { n: pendingSync },
              )}
              detail={t('home.pendingSyncDetail')}
              tone="warning"
            />
          ) : null}
          <AccuracyRow
            label={t('home.lastSync', { when: relTime(t, d.last_sync_at) })}
            detail={
              api?.mode === 'demo' ? t('home.demoNoSync') : t('home.syncDetail')
            }
            tone={d.last_sync_at ? 'ok' : 'warning'}
          />
          <AccuracyRow
            label={
              capture.status === 'granted'
                ? t('home.captureOn')
                : capture.status === 'unsupported'
                ? t('home.captureUnavailable')
                : t('home.captureOff')
            }
            detail={
              capture.status === 'granted'
                ? t('home.captureOnDetail')
                : capture.status === 'unsupported'
                ? t('home.captureUnavailableDetail')
                : t('home.captureOffDetail')
            }
            tone={capture.status === 'granted' ? 'ok' : 'warning'}
            onPress={
              capture.status === 'denied'
                ? () => nav.pushInTab('settings', 'NotificationSettings')
                : capture.status === 'granted'
                ? () => nav.pushInTab('settings', 'TrackingCheck')
                : undefined
            }
            last
          />
        </Card>
      </MoreOptions>

      {api?.mode === 'demo' ? (
        <InfoNote tone="gold" text={t('home.demoNote')} />
      ) : null}
    </>
  );
}

function AccuracyRow({
  label,
  detail,
  tone,
  onPress,
  last,
}: {
  label: string;
  detail: string;
  tone: 'ok' | 'warning';
  onPress?: () => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const content = (
    <>
      <Text
        style={[
          styles.accMark,
          { color: tone === 'ok' ? colors.moneyIn : colors.warning },
        ]}
      >
        {tone === 'ok' ? '✓' : '!'}
      </Text>
      <View style={styles.flex}>
        <Text style={[type.body, { color: colors.text }]}>{label}</Text>
        <Text style={[type.caption, { color: colors.textMuted }]}>
          {detail}
        </Text>
      </View>
      {onPress ? (
        <Icon name="chevronRight" size={14} color={colors.textMuted} />
      ) : null}
    </>
  );
  const style = [styles.accRow, !last && styles.accDivider];
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${detail}`}
      style={style}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style} accessible accessibilityLabel={`${label}. ${detail}`}>
      {content}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    hero: { paddingVertical: spacing.xl },
    label: { ...type.label, color: c.gold, marginBottom: spacing.xs },
    lead: { ...type.lead, color: c.textMuted },
    caption: { ...type.caption, color: c.textMuted, marginTop: spacing.md },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.sm,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    heroKey: { ...type.body, color: c.text, flexShrink: 1 },
    mainAction: { marginTop: spacing.lg },
    budgetCard: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.lg,
    },
    ringPct: { ...type.bodyStrong, color: c.text },
    budgetText: { flex: 1, marginHorizontal: spacing.lg },
    budgetLine: { ...type.lead, color: c.text },
    tapHint: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
    privacy: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH - 8,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
    },
    privacyOn: { borderColor: c.gold, backgroundColor: c.goldMuted },
    pressed: { opacity: 0.7 },
    privacyGlyph: { fontSize: 18, marginRight: spacing.xs },
    privacyText: { ...type.small, fontWeight: '600', color: c.text },
    accRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.lg,
      minHeight: MIN_TOUCH + 12,
    },
    accDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    accMark: {
      ...type.bodyStrong,
      fontSize: 20,
      width: 24,
      marginRight: spacing.sm,
      textAlign: 'center',
    },
    listCard: { paddingHorizontal: spacing.lg },
  });
