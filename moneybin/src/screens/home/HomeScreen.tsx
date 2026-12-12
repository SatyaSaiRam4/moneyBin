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
import {
  greeting,
  istDayKey,
  istMonthKey,
  monthLabel,
  relativeTime,
  toIST,
} from '../../utils/date';
import { formatPaise } from '../../utils/money';
import { BudgetAlertBanner, UpcomingDuesCard } from '../insights/widgets';
import { useCaptureStatus } from '../shared/hooks';
import { GRADE_LABEL } from '../accuracy/HealthScreen';
import { usePendingSyncCount } from '../../services/useOfflineSync';

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function HomeScreen() {
  const nav = useNav();
  const { prefs, update } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const month = istMonthKey();
  const dash = useQuery(api => api.getDashboard(month), [month]);
  const me = useQuery(api => api.getMe(), []);
  const now = toIST(new Date());
  const name = me.data?.profile.display_name;
  const eyebrow = `${WEEKDAYS[now.getUTCDay()]}, ${now.getUTCDate()} ${
    MONTHS[now.getUTCMonth()]
  }`;

  return (
    <View style={styles.flex}>
      <Screen
        eyebrow={eyebrow}
        title={`${greeting()}${name ? `, ${name}` : ''}`}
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
              accessibilityLabel="Privacy mode, hide amounts"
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
                {prefs.privacyMode ? '••••' : '₹ Hide'}
              </Text>
            </Pressable>
          </View>
        }
      >
        <QueryView query={dash}>
          {d => <HomeBody d={d} month={month} />}
        </QueryView>
      </Screen>
      <Fab onPress={() => nav.openAddPayment()} />
    </View>
  );
}

function HomeBody({ d, month }: { d: Dashboard; month: string }) {
  const nav = useNav();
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
  const recent = d.recent.filter(t => !hiddenIds.has(t.id));

  return (
    <>
      {/* Hero */}
      <Card variant="gold" style={styles.hero}>
        <Text style={styles.label}>{monthLabel(month)} · cash flow</Text>
        <AmountText
          paise={d.cash_flow_paise}
          size="hero"
          showPlus
          arrow={false}
          color={colors.text}
        />
        <Text style={styles.caption}>
          Confirmed payments only · pending & failed excluded
        </Text>
        <View style={styles.heroRow}>
          <View style={styles.flex}>
            <Text style={styles.label}>Income</Text>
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
            <Text style={styles.label}>Expenses</Text>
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
          accessibilityLabel="Budgets"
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
                ? `Budget ${Math.round(spentRatio * 100)} percent used`
                : 'No budget set'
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
                <Text style={styles.tiny}>
                  {(d.budget_remaining_paise ?? 0) < 0 ? 'over' : 'left'}
                </Text>
              </>
            ) : (
              <Text style={styles.tiny}>No budget</Text>
            )}
          </ProgressRing>
          <Text style={[styles.label, styles.mtSm]}>Budget</Text>
        </Card>
        <View style={[styles.flex, styles.tiles]}>
          <Card
            style={styles.tile}
            onPress={() => nav.switchTab('people')}
            accessibilityLabel={`Owed to you ${formatPaise(
              d.receivable_paise,
            )}`}
          >
            <Text style={styles.label}>Owed to you</Text>
            <AmountText
              paise={d.receivable_paise}
              direction="in"
              size="md"
              decimals="never"
            />
            <Text style={styles.tiny}>Confirmed loans</Text>
          </Card>
          <Card
            style={[styles.tile, styles.mtSm]}
            onPress={() => nav.switchTab('people')}
            accessibilityLabel={`You owe ${formatPaise(d.payable_paise)}`}
          >
            <Text style={styles.label}>You owe</Text>
            <AmountText
              paise={d.payable_paise}
              direction="out"
              size="md"
              decimals="never"
            />
            <Text style={styles.tiny}>Confirmed loans</Text>
          </Card>
        </View>
      </View>

      {/* Upcoming dues (D12) */}
      <SectionHeader
        title="Upcoming dues"
        actionLabel="Forecast"
        onAction={() => nav.pushInTab('plan', 'Forecast')}
      />
      <UpcomingDuesCard limit={3} />

      {/* Accuracy */}
      <SectionHeader title="Accuracy" />
      <Card padded={false}>
        <AccuracyRow
          label={
            d.review_count > 0
              ? `${d.review_count} item${
                  d.review_count === 1 ? '' : 's'
                } to review`
              : 'Nothing to review'
          }
          detail={
            d.review_count > 0
              ? 'Missing purpose, duplicates, unknown people'
              : 'Your records look complete'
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
          label={`Last sync ${relativeTime(d.last_sync_at)}`}
          detail={
            api?.mode === 'demo'
              ? 'Demo data — nothing is synced'
              : 'Captured payments upload when you open the app'
          }
          tone={d.last_sync_at ? 'ok' : 'warning'}
        />
        <AccuracyRow
          label={
            capture.status === 'granted'
              ? 'Payment capture on'
              : capture.status === 'unsupported'
              ? 'Payment capture unavailable'
              : 'Payment capture off'
          }
          detail={
            capture.status === 'granted'
              ? 'PhonePe, GPay, Paytm & bank alerts are read'
              : capture.status === 'unsupported'
              ? 'Add payments manually or import a CSV'
              : 'Tap to allow notification access'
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
      <SectionHeader title="Daily spend" />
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
            title="No spending yet"
            body="Bars appear as payments are recorded this month."
          />
        )}
      </Card>

      {/* Top categories */}
      <SectionHeader
        title="Top categories"
        actionLabel="Reports"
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
          <EmptyState compact icon="plan" title="No categories yet" />
        )}
      </Card>

      {/* Recent */}
      <SectionHeader
        title="Recent activity"
        actionLabel="See all"
        onAction={() => nav.switchTab('transactions')}
      />
      <Card padded={false} style={styles.listCard}>
        {recent.length ? (
          recent.map(t => (
            <TxnRow
              key={t.id}
              t={t}
              onPress={() => nav.push('TransactionDetail', { id: t.id })}
            />
          ))
        ) : (
          <EmptyState
            compact
            title="No payments yet"
            body="Add your first payment or import a bank CSV."
            actionLabel="Add payment"
            onAction={() => nav.openAddPayment()}
          />
        )}
      </Card>
      {api?.mode === 'demo' ? (
        <InfoNote
          tone="gold"
          text="You're exploring demo data. Sign in from Settings to track your own money."
        />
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
