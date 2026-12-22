import React, { useEffect, useRef } from 'react';
import { Animated, Dimensions, StyleSheet, View } from 'react-native';
import { ScreenBoundary } from './ScreenBoundary';
import { AddPaymentFlow } from '../screens/add/AddPaymentFlow';
import { AiSettingsScreen } from '../screens/ai/AiSettingsScreen';
import { MayaScreen } from '../screens/maya/MayaScreen';
import { MayaSettingsScreen } from '../screens/maya/MayaSettingsScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { GroupDetailScreen } from '../screens/groups/GroupDetailScreen';
import { GroupJoinHandler } from '../screens/groups/JoinGroupSheet';
import { ImportScreen } from '../screens/import/ImportScreen';
import type { StartAction } from '../screens/onboarding/Onboarding';
import { MoneyScreen } from '../screens/people/MoneyScreen';
import { NeedsAnswerScreen } from '../screens/people/NeedsAnswerScreen';
import { NotificationsScreen } from '../screens/people/NotificationsScreen';
import { NotificationTypesScreen } from '../screens/people/NotificationTypesScreen';
import { PeopleScreen } from '../screens/people/PeopleScreen';
import { PersonDetailScreen } from '../screens/people/PersonDetailScreen';
import {
  RegularPaymentsScreen,
  SubscriptionsAlias,
} from '../screens/people/RegularPaymentsScreen';
import { BudgetsScreen, GoalsScreen } from '../screens/plan/BudgetsGoals';
import { PlanScreen } from '../screens/plan/PlanScreen';
import {
  RefundsScreen,
  SafeToSpendScreen,
} from '../screens/plan/PlanTools';
import { ReportsScreen } from '../screens/reports/ReportsScreen';
import { BanksScreen } from '../screens/settings/BanksScreen';
import { SetupTrackingScreen } from '../screens/settings/SetupTrackingScreen';
import {
  AlertsScreen,
  AppearanceScreen,
  PrivacyLockScreen,
  SignInPhonesScreen,
} from '../screens/settings/SettingsPages';
import {
  AnnualSummaryScreen,
  CompareScreen,
  ForecastScreen,
} from '../screens/insights/ForecastCompare';
import { MoneyLeaksScreen } from '../screens/insights/MoneyHabits';
import {
  EmergencyFundScreen,
  NetWorthScreen,
  PlanningSettingsScreen,
} from '../screens/insights/WealthPlanning';
import { ReviewScreen } from '../screens/review/ReviewScreen';
import { AccountScreen } from '../screens/settings/AccountScreen';
import { SecurityScreen } from '../screens/settings/SecurityScreen';
import { AccountRecoveryScreen } from '../screens/settings/AccountRecoveryScreen';
import { ConfirmItsYouSheet } from '../screens/settings/ConfirmItsYouSheet';
import { TrackingOwnerPrompt } from '../screens/settings/TrackingOwnerSheet';
import { SignInWaysScreen } from '../screens/settings/SignInWaysScreen';
import { YourPhonesScreen } from '../screens/settings/YourPhonesScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import {
  EmailGuideScreen,
  EmailTrackingScreen,
} from '../screens/settings/EmailTrackingScreen';
import {
  BankAccountsScreen,
  TrackingCheckScreen,
} from '../screens/settings/TrackingScreens';
import {
  AboutScreen,
  AccountsScreen,
  CategoriesScreen,
  ConsentsScreen,
  HelpScreen,
  NotificationSettingsScreen,
} from '../screens/settings/SettingsSubScreens';
import { TransactionDetailScreen } from '../screens/transactions/TransactionDetailScreen';
import { TransactionsScreen } from '../screens/transactions/TransactionsScreen';
import { warmServers } from '../api/serverPool';
import { startCaptureSync } from '../services/captureSync';
import { useOfflineSync } from '../services/useOfflineSync';
import {
  AccountDetailScreen,
  DataPrivacyScreen,
  HealthScreen,
  StatementReconScreen,
} from '../screens/accuracy';
import { NativeBridges } from '../services/NativeBridges';
import { VaultScreen } from '../screens/attachments';
import { useData } from '../state/DataContext';
import { useSession } from '../state/SessionContext';
import { useToast } from '../state/ToastContext';
import { useTheme } from '../theme';
import { FocusContext } from './focus';
import { NavProvider, useNav } from './NavContext';
import { RouteInfoContext } from './RouteInfo';
import type { MainTab, Route, RouteName, ScreenProps } from './routes';
import { TabBar } from './TabBar';

type ScreenMap = { [N in RouteName]: React.ComponentType<ScreenProps<N>> };

export const SCREENS: ScreenMap = {
  Home: HomeScreen,
  Transactions: TransactionsScreen,
  TransactionDetail: TransactionDetailScreen,
  People: PeopleScreen,
  PersonDetail: PersonDetailScreen,
  Review: ReviewScreen,
  Plan: PlanScreen,
  Budgets: BudgetsScreen,
  Goals: GoalsScreen,
  SafeToSpend: SafeToSpendScreen,
  Recurring: RegularPaymentsScreen,
  Regular: RegularPaymentsScreen,
  Refunds: RefundsScreen,
  Reports: ReportsScreen,
  SetupTracking: SetupTrackingScreen,
  Banks: BanksScreen,
  Appearance: AppearanceScreen,
  MayaSettings: MayaSettingsScreen,
  PrivacyLock: PrivacyLockScreen,
  Alerts: AlertsScreen,
  SignInPhones: SignInPhonesScreen,
  Import: ImportScreen,
  Settings: SettingsScreen,
  Account: AccountScreen,
  Accounts: AccountsScreen,
  Categories: CategoriesScreen,
  NotificationSettings: NotificationSettingsScreen,
  TrackingCheck: TrackingCheckScreen,
  BankAccounts: BankAccountsScreen,
  EmailTracking: EmailTrackingScreen,
  EmailGuide: EmailGuideScreen,
  Consents: ConsentsScreen,
  Help: HelpScreen,
  About: AboutScreen,
  // Maya replaced Ask; `Ask` stays as an alias so old links ({ question }) still work
  Ask: MayaScreen,
  Maya: MayaScreen,
  AiSettings: AiSettingsScreen,
  GroupDetail: GroupDetailScreen,
  Forecast: ForecastScreen,
  ComparePeriods: CompareScreen,
  AnnualSummary: AnnualSummaryScreen,
  MoneyLeaks: MoneyLeaksScreen,
  Subscriptions: SubscriptionsAlias,
  UpcomingDues: RegularPaymentsScreen,
  EmergencyFund: EmergencyFundScreen,
  NetWorth: NetWorthScreen,
  PlanningSettings: PlanningSettingsScreen,
  StatementRecon: StatementReconScreen,
  Health: HealthScreen,
  AccountDetail: AccountDetailScreen,
  DataPrivacy: DataPrivacyScreen,
  Security: SecurityScreen,
  SignInWays: SignInWaysScreen,
  YourPhones: YourPhonesScreen,
  AccountRecovery: AccountRecoveryScreen,
  Vault: VaultScreen,
  Notifications: NotificationsScreen,
  NotificationTypes: NotificationTypesScreen,
  NeedsAnswer: NeedsAnswerScreen,
  Money: MoneyScreen,
};

export const TAB_ORDER: MainTab[] = [
  'home',
  'people',
  'reports',
  'maya',
];

export function MainApp({
  initialAction,
  children,
}: {
  initialAction?: StartAction | null;
  /** Extra nodes rendered inside the navigation context (used by tests). */
  children?: React.ReactNode;
}) {
  return (
    <NavProvider>
      <Main initialAction={initialAction} />
      {children}
    </NavProvider>
  );
}

function Main({ initialAction }: { initialAction?: StartAction | null }) {
  const nav = useNav();
  const { api } = useSession();
  const { invalidate } = useData();
  const { show } = useToast();
  const { colors } = useTheme();
  useOfflineSync(); // replay offline transaction writes (A13)
  // Two identical servers: wake both once so the standby is warm if the main one fails.
  useEffect(() => {
    if (api?.mode === 'real') {
      warmServers();
    }
  }, [api?.mode]);

  // One-shot action chosen at the end of onboarding.
  const actionDone = useRef(false);
  useEffect(() => {
    if (actionDone.current || !initialAction) {
      return;
    }
    actionDone.current = true;
    if (initialAction === 'manual') {
      nav.openAddPayment();
    } else if (initialAction === 'import') {
      nav.push('Import');
    }
  }, [initialAction, nav]);

  // Notification capture → /v1/events/batch on foreground (real mode only).
  useEffect(() => {
    if (!api) {
      return;
    }
    return startCaptureSync(api, r => {
      invalidate();
      if (r.accepted > 0) {
        show({
          message: `${r.accepted} new payment${
            r.accepted === 1 ? '' : 's'
          } captured`,
        });
      }
    });
  }, [api, invalidate, show]);

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      {TAB_ORDER.filter(t => nav.mounted.has(t)).map(t => (
        <TabContainer key={t} active={nav.tab === t}>
          {nav.stacks[t].map((route, i, arr) => (
            <StackCard
              key={route.key}
              animate={i > 0}
              visible={i >= arr.length - 2}
            >
              <FocusContext.Provider
                value={nav.tab === t && i === arr.length - 1}
              >
                <RouteInfoContext.Provider value={{ tab: t, isRoot: i === 0 }}>
                  <RouteView route={route} />
                </RouteInfoContext.Provider>
              </FocusContext.Provider>
            </StackCard>
          ))}
        </TabContainer>
      ))}
      <TabBar />
      <AddPaymentFlow prefill={nav.addPayment} onClose={nav.closeAddPayment} />
      <GroupJoinHandler />
      <NativeBridges />
      <ConfirmItsYouSheet />
      <TrackingOwnerPrompt />
    </View>
  );
}

function RouteView({ route }: { route: Route }) {
  const Comp = SCREENS[route.name] as React.ComponentType<{ params: unknown }>;
  return (
    <ScreenBoundary resetKey={route.name}>
      <Comp params={route.params} />
    </ScreenBoundary>
  );
}

/** Inactive tabs stay mounted (state preserved) but hidden; activation fades in. */
function TabContainer({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  const opacity = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    if (active) {
      opacity.setValue(0.4);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [active, opacity]);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity }, !active && styles.hidden]}
      pointerEvents={active ? 'auto' : 'none'}
    >
      {children}
    </Animated.View>
  );
}

/** A pushed screen slides in from the right. Screens deeper than one level below the top are hidden. */
function StackCard({
  animate,
  visible,
  children,
}: {
  animate: boolean;
  visible: boolean;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const width = Dimensions.get('window').width;
  const x = useRef(new Animated.Value(animate ? width : 0)).current;
  useEffect(() => {
    if (animate) {
      Animated.spring(x, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 260,
        mass: 0.9,
      }).start();
    }
  }, [animate, x]);
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: colors.bg, transform: [{ translateX: x }] },
        !visible && styles.hidden,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { display: 'none' },
});
