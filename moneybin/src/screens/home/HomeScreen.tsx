import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Dashboard } from '../../api/types';
import {
  AmountText,
  BarChart,
  BreakdownList,
  Card,
  EmptyState,
  Fab,
  Icon,
  InfoNote,
  ProgressRing,
  QueryView,
  Screen,
  SectionHeader,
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
import { greetingText, longToday, monthName, relTime } from '../../i18n/format';
import { istDayKey, istMonthKey } from '../../utils/date';
import { formatPaise } from '../../utils/money';
import { BudgetAlertBanner, UpcomingDuesCard } from '../insights/widgets';
import { useCaptureStatus } from '../shared/hooks';
import { GRADE_LABEL } from '../accuracy/HealthScreen';
import { usePendingSyncCount } from '../../services/useOfflineSync';
import { HomeCartCard } from '../cart/HomeCartCard';

export function HomeScreen() {
  const nav = useNav();
  const { prefs, update, t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const month = istMonthKey();
  const dash = useQuery(api => api.getDashboard(month), [month]);
  const me = useQuery(api => api.getMe(), []);
  const name = me.data?.profile.display_name;
  const eyebrow = longToday(t);

  return (
    <View style={styles.flex}>
      <Screen
        eyebrow={eyebrow}
        title={`${greetingText(t)}${name ? `, ${name}` : ''}`}
        fabSpace
        refreshing={dash.refreshing}
        onRefresh={dash.refetch}
        right={
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => nav.push('Ask')}
              accessibilityRole="button"
              accessibilityLabel="Ask MoneyTrack, AI assistant"
              style={({ pressed }) => [styles.ask, pressed && styles.pressed]}
              testID="home-ask"
            >
              <Text style={[type.caption, styles.askGlyph]}>✦</Text>
              <Text style={[type.caption, styles.askText]}>Ask</Text>
            </Pressable>
            <Pressable
              onPress={() => update({ privacyMode: !prefs.privacyMode })}
              accessibilityRole="switch"
              accessibilityLabel={t('home.privacyA11y')}
              accessibilityState={{ checked: prefs.privacyMode }}
              style={[
                styles.privacy,
                prefs.privacyMode && { borderColor: colors.gold },
              ]}
            >
              <Text
                style={[
                  type.caption,
                  { color: prefs.privacyMode ? colors.gold : colors.textMuted },
                ]}
              >
                {prefs.privacyMode ? '••••' : t('home.hide')}
              </Text>
            </Pressable>
          </View>
        }
      >
        <QueryView query={dash}>
          {d => <HomeBody d={d} month={month} />}
        </QueryView>
      </Screen>
      <Fab onPress={() => nav.openAddPayment()} label={t('home.addPayment')} />
    </View>
  );
}

function HomeBody({ d, month }: { d: Dashboard; month: string }) {
  const nav = useNav();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { hiddenIds } = useData();
  const { api } = useSession();
  const capture = useCaptureStatus();
  const health = useQuery(a => a.getTransactionHealth(), []);
  const pendingSync = usePendingSyncCount();
  const today = istDayKey(new Date());

  const budgetTotal = d.budget_total_paise;
  const spentRatio = budgetTotal ? d.budget_spent_paise / budgetTotal : 0;
  const recent = d.recent.filter(x => !hiddenIds.has(x.id));

  return (
    <>
      {/* Hero */}
      <Card variant="gold" style={styles.hero}>
        <Text style={styles.label}>
          {t('home.cashFlow', { month: monthName(t, month) })}
        </Text>
        <AmountText
          paise={d.cash_flow_paise}
          size="hero"
          showPlus
          arrow={false}
          color={colors.text}
        />
        <Text style={styles.caption}>{t('home.confirmedOnly')}</Text>
        <View style={styles.heroRow}>
          <View style={styles.flex}>
            <Text style={styles.label}>{t('home.income')}</Text>
            <AmountText
              paise={d.income_paise}
              direction="in"
              size="md"
              decimals="never"
            />
          </View>
          <View
            style={[styles.vRule, { backgroundColor: colors.hairlineGold }]}
          />
          <View style={[styles.flex, styles.padL]}>
            <Text style={styles.label}>{t('home.expenses')}</Text>
            <AmountText
              paise={d.expense_paise}
              direction="out"
              size="md"
              decimals="never"
            />
          </View>
        </View>
      </Card>

      <BudgetAlertBanner />

      {/* Budget ring + owes tiles */}
      <View style={styles.row2}>
        <Card
          style={[styles.flex, styles.ringCard]}
          onPress={() => nav.pushInTab('plan', 'Budgets')}
          accessibilityLabel={t('home.budgets')}
        >
          <ProgressRing
            size={108}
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
            {budgetTotal ? (
              <>
                <AmountText
                  paise={Math.abs(d.budget_remaining_paise ?? 0)}
                  size="sm"
                  decimals="never"
                  color={
                    (d.budget_remaining_paise ?? 0) < 0
                      ? colors.moneyOut
                      : colors.text
                  }
                />
                <Text style={styles.tiny} maxFontSizeMultiplier={1.3}>
                  {(d.budget_remaining_paise ?? 0) < 0
                    ? t('home.over')
                    : t('home.left')}
                </Text>
              </>
            ) : (
              <Text style={styles.tiny} maxFontSizeMultiplier={1.3}>
                {t('home.noBudget')}
              </Text>
            )}
          </ProgressRing>
          <Text style={[styles.label, styles.mtSm]}>{t('home.budget')}</Text>
        </Card>
        <View style={[styles.flex, styles.tiles]}>
          <Card
            style={styles.tile}
            onPress={() => nav.switchTab('people')}
            accessibilityLabel={`${t('home.owedToYou')} ${formatPaise(
              d.receivable_paise,
            )}`}
          >
            <Text style={styles.label}>{t('home.owedToYou')}</Text>
            <AmountText
              paise={d.receivable_paise}
              direction="in"
              size="md"
              decimals="never"
            />
            <Text style={styles.tiny}>{t('home.confirmedLoans')}</Text>
          </Card>
          <Card
            style={[styles.tile, styles.mtSm]}
            onPress={() => nav.switchTab('people')}
            accessibilityLabel={`${t('home.youOwe')} ${formatPaise(
              d.payable_paise,
            )}`}
          >
            <Text style={styles.label}>{t('home.youOwe')}</Text>
            <AmountText
              paise={d.payable_paise}
              direction="out"
              size="md"
              decimals="never"
            />
            <Text style={styles.tiny}>{t('home.confirmedLoans')}</Text>
          </Card>
        </View>
      </View>

      {/* Smart Cart entry */}
      <HomeCartCard />

      {/* Upcoming dues (D12) */}
      <SectionHeader
        title="Upcoming dues"
        actionLabel="Forecast"
        onAction={() => nav.pushInTab('plan', 'Forecast')}
      />
      <UpcomingDuesCard limit={3} />

      {/* Accuracy */}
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
              ? `Record health ${health.data.score}/100 · ${
                  GRADE_LABEL[health.data.grade]
                }`
              : 'Record health'
          }
          detail="Duplicates, statement gaps, transfers & more"
          tone={!health.data || health.data.score >= 75 ? 'ok' : 'warning'}
          onPress={() => nav.push('Health')}
        />
        {pendingSync > 0 ? (
          <AccuracyRow
            label={`${pendingSync} change${
              pendingSync === 1 ? '' : 's'
            } waiting to sync`}
            detail="Saved on this phone; uploads when you’re back online"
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
              : undefined
          }
          last
        />
      </Card>

      {/* Daily spend */}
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

      {/* Top categories */}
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

      {/* Recent */}
      <SectionHeader
        title={t('home.recent')}
        actionLabel={t('common.seeAll')}
        onAction={() => nav.switchTab('transactions')}
      />
      <Card padded={false} style={styles.listCard}>
        {recent.length ? (
          recent.map(x => (
            <TxnRow
              key={x.id}
              t={x}
              onPress={() => nav.push('TransactionDetail', { id: x.id })}
            />
          ))
        ) : (
          <EmptyState
            compact
            title={t('home.noPayments')}
            body={t('home.noPaymentsBody')}
            actionLabel={t('home.addPayment')}
            onAction={() => nav.openAddPayment()}
          />
        )}
      </Card>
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
      <View
        style={[
          styles.dot,
          { backgroundColor: tone === 'ok' ? colors.moneyIn : colors.warning },
        ]}
      />
      <View style={styles.flex}>
        <Text style={[type.body, { color: colors.text }]}>
          {tone === 'ok' ? '✓ ' : '! '}
          {label}
        </Text>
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
    hero: { paddingVertical: spacing.xxl },
    label: { ...type.label, color: c.textMuted, marginBottom: spacing.xs },
    caption: { ...type.caption, color: c.textFaint, marginTop: spacing.xs },
    heroRow: {
      flexDirection: 'row',
      marginTop: spacing.xl,
      paddingTop: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    vRule: { width: StyleSheet.hairlineWidth },
    padL: { paddingLeft: spacing.lg },
    row2: { flexDirection: 'row', marginTop: spacing.md },
    ringCard: {
      alignItems: 'center',
      marginRight: spacing.md,
      paddingVertical: spacing.lg,
    },
    tiles: {},
    tile: { flex: 1, padding: spacing.lg, justifyContent: 'center' },
    mtSm: { marginTop: spacing.md },
    tiny: { ...type.caption, color: c.textMuted },
    headerActions: { flexDirection: 'row', alignItems: 'center' },
    ask: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 36,
      minWidth: MIN_TOUCH,
      paddingHorizontal: spacing.md,
      marginRight: spacing.sm,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      backgroundColor: c.goldMuted,
    },
    askGlyph: { color: c.gold, marginRight: spacing.xs },
    askText: { color: c.goldLight, fontWeight: '600', letterSpacing: 0.4 },
    pressed: { opacity: 0.7 },
    privacy: {
      minHeight: 36,
      minWidth: MIN_TOUCH,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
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
    dot: { width: 8, height: 8, borderRadius: 4, marginRight: spacing.md },
    listCard: { paddingHorizontal: spacing.lg },
  });
