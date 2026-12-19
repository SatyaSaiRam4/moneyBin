import type { Direction, TxnKind, TxnStatus, AppSource } from '../api/types';
import type { MayaParams } from '../maya/trigger';

/** The five bottom tabs, in order. */
export type MainTab = 'home' | 'people' | 'shopping' | 'reports' | 'maya';
/**
 * Old tab names. They are no longer tabs; `pushInTab` / `switchTab` still accept them and map them:
 * transactions → Home + "All payments", plan → Reports tab, settings → Home + Settings.
 */
export type LegacyTab = 'transactions' | 'plan' | 'settings';
export type TabKey = MainTab | LegacyTab;

export interface TxnListFilter {
  direction?: Direction;
  status?: TxnStatus;
  kind?: TxnKind;
  needs_review?: boolean;
  /** From a Reports row: the date range, and one category / person / bank account / app. */
  from?: string;
  to?: string;
  category_id?: string;
  person_id?: string;
  account_id?: string;
  app_source?: AppSource;
}

/** Route name -> params. */
export interface RouteParams {
  Home: undefined;
  Transactions: { filter?: TxnListFilter } | undefined;
  TransactionDetail: { id: string };
  People: undefined;
  PersonDetail: { id: string };
  Review: { tab?: ReviewTab } | undefined;
  Plan: undefined;
  Budgets: undefined;
  Goals: undefined;
  SafeToSpend: undefined;
  Recurring: undefined;
  Refunds: undefined;
  /** Reports tab (first screen of the Reports tab). */
  Reports: undefined;
  /** The earlier "Where did my money go?" report list. */
  ReportsClassic: undefined;
  /** Set up tracking: one button that turns everything on. */
  SetupTracking: { auto?: boolean } | undefined;
  /** Settings → Appearance (theme + language). */
  Appearance: undefined;
  /** Settings → Maya (voice). */
  MayaSettings: undefined;
  /** Settings → Privacy & lock. */
  PrivacyLock: undefined;
  /** Settings → Alerts (types, reminders, quiet hours). */
  Alerts: undefined;
  /** Settings → Sign-in & phones. */
  SignInPhones: undefined;
  Import: undefined;
  Settings: undefined;
  Accounts: undefined;
  Categories: undefined;
  NotificationSettings: undefined;
  // Phase 1A: capture diagnostics and accounts found from bank SMS
  TrackingCheck: undefined;
  BankAccounts: undefined;
  Consents: undefined;
  Help: { type?: 'missing_payment' | 'bug' | 'feedback' | 'other' } | undefined;
  About: undefined;
  Account: undefined;
  /** Old name of Maya (kept so old links work). */
  Ask: MayaParams | undefined;
  Maya: MayaParams | undefined;
  AiSettings: undefined;
  // groups (E01-E07)
  GroupDetail: { id: string };
  // insights & planning
  Forecast: undefined;
  ComparePeriods: undefined;
  AnnualSummary: undefined;
  MoneyLeaks: undefined;
  Subscriptions: undefined;
  UpcomingDues: undefined;
  EmergencyFund: undefined;
  NetWorth: undefined;
  PlanningSettings: undefined;
  // accuracy & privacy
  StatementRecon: { importId: string };
  Health: undefined;
  AccountDetail: { id: string };
  DataPrivacy: undefined;
  Security: undefined;
  // Phase 1B: sign-in ways, phones, recovery
  SignInWays: undefined;
  YourPhones: undefined;
  AccountRecovery: undefined;
  // receipts & voice notes (A16 / C06 / F14)
  Vault: undefined;
  // Smart Cart — scan, track & save
  SmartCart: undefined;
  /** startScan: open the continuous scanner right away ("Scan products" mode) */
  CartSession: { id: string; startScan?: boolean };
  CartPrices: { key?: string } | undefined;
  // Phase 2: alerts, questions, money lists
  Notifications: undefined;
  NotificationTypes: undefined;
  NeedsAnswer: { questionId?: string } | undefined;
  Money: { tab?: 'receive' | 'pay' | 'regular' } | undefined;
  // Smart Shopping modes (Quick Calculator, Speak your list, Scan the full bill)
  ShopCalc: undefined;
  /** cartId: add the spoken items to this cart; without it a new trip is started */
  ShopVoice: { cartId?: string } | undefined;
  /** cartId: complete this cart from its bill; without it a cart is made from the bill alone */
  ShopBill: { cartId?: string } | undefined;
}

export type ReviewTab =
  | 'missing'
  | 'person'
  | 'duplicates'
  | 'refunds'
  | 'pending'
  | 'transfers'
  | 'statements';

export type RouteName = keyof RouteParams;

export interface Route<N extends RouteName = RouteName> {
  key: string;
  name: N;
  params: RouteParams[N];
}

export interface ScreenProps<N extends RouteName> {
  params: RouteParams[N];
}

export const TAB_ROOTS: Record<MainTab, RouteName> = {
  home: 'Home',
  people: 'People',
  shopping: 'SmartCart',
  reports: 'Reports',
  maya: 'Maya',
};

/** Where an old tab name now lives (and the screen to show on top of it, if any). */
export const LEGACY_TAB: Record<LegacyTab, { tab: MainTab; route?: RouteName }> =
  {
    transactions: { tab: 'home', route: 'Transactions' },
    plan: { tab: 'reports' },
    settings: { tab: 'home', route: 'Settings' },
  };

export const isLegacyTab = (t: TabKey): t is LegacyTab => t in LEGACY_TAB;

/** Routes that are the first screen of a tab: opening them always means "go to that tab". */
export const ROOT_TAB: Partial<Record<RouteName, MainTab>> = {
  People: 'people',
  SmartCart: 'shopping',
  Reports: 'reports',
  Maya: 'maya',
  Ask: 'maya',
};

/** Prefill for the add-payment flow. */
export interface AddPaymentPrefill {
  direction?: Direction;
  kind?: TxnKind;
  person_id?: string;
  person_name?: string;
  purpose?: string;
}
