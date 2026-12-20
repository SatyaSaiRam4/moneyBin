import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackHandler } from 'react-native';
import {
  isLegacyTab,
  LEGACY_TAB,
  ROOT_TAB,
  TAB_ROOTS,
  type AddPaymentPrefill,
  type Route,
  type RouteName,
  type MainTab,
  type RouteParams,
  type TabKey,
} from './routes';

let keySeq = 0;
const makeRoute = <N extends RouteName>(
  name: N,
  params: RouteParams[N],
): Route<N> => ({
  key: `${name}-${++keySeq}`,
  name,
  params,
});

type Stacks = Record<MainTab, Route[]>;

interface NavValue {
  tab: MainTab;
  stacks: Stacks;
  /** Tabs that have been visited (mounted lazily). */
  mounted: Set<MainTab>;
  switchTab: (t: TabKey) => void;
  /** Show a tab's first page again (what tapping a tab in the bar does). */
  resetTab: (t: MainTab) => void;
  push: <N extends RouteName>(
    name: N,
    ...params: undefined extends RouteParams[N]
      ? [RouteParams[N]?]
      : [RouteParams[N]]
  ) => void;
  /** Switch to tab and push onto it. */
  pushInTab: <N extends RouteName>(
    tab: TabKey,
    name: N,
    params?: RouteParams[N],
  ) => void;
  pop: () => void;
  popToTop: () => void;
  canGoBack: boolean;
  addPayment: AddPaymentPrefill | null;
  openAddPayment: (prefill?: AddPaymentPrefill) => void;
  closeAddPayment: () => void;
}

const Ctx = createContext<NavValue | null>(null);

const initialStacks = (): Stacks => ({
  home: [makeRoute('Home', undefined)],
  people: [makeRoute('People', undefined)],
  reports: [makeRoute('Reports', undefined)],
  maya: [makeRoute('Maya', undefined)],
});

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTab] = useState<MainTab>('home');
  const [stacks, setStacks] = useState<Stacks>(initialStacks);
  const [mounted, setMounted] = useState<Set<MainTab>>(new Set(['home']));
  const [addPayment, setAddPayment] = useState<AddPaymentPrefill | null>(null);

  const tabRef = useRef(tab);
  tabRef.current = tab;

  const switchMain = useCallback((t: MainTab) => {
    setMounted(m => (m.has(t) ? m : new Set(m).add(t)));
    setTab(prev => {
      if (prev === t) {
        // re-tapping the active tab pops to its root
        setStacks(s => ({ ...s, [t]: s[t].slice(0, 1) }));
      }
      return t;
    });
    tabRef.current = t;
  }, []);

  const resetTab = useCallback((t: MainTab) => {
    setStacks(s => (s[t].length > 1 ? { ...s, [t]: s[t].slice(0, 1) } : s));
  }, []);

  const switchTab = useCallback(
    (key: TabKey) => {
      if (isLegacyTab(key)) {
        const { tab: t, route } = LEGACY_TAB[key];
        if (!route) {
          switchMain(t);
          return;
        }
        // old "Payments" / "Settings" tabs are now screens on top of Home
        setMounted(m => (m.has(t) ? m : new Set(m).add(t)));
        setTab(t);
        tabRef.current = t;
        setStacks(s => {
          const top = s[t][s[t].length - 1];
          return top?.name === route
            ? s
            : { ...s, [t]: [...s[t], makeRoute(route, undefined)] };
        });
        return;
      }
      switchMain(key);
    },
    [switchMain],
  );

  const push = useCallback(
    <N extends RouteName>(name: N, params?: RouteParams[N]) => {
      const t = tabRef.current;
      setStacks(s => ({
        ...s,
        [t]: [...s[t], makeRoute(name, params as RouteParams[N])],
      }));
    },
    [],
  ) as NavValue['push'];

  const pushInTab = useCallback(
    <N extends RouteName>(key: TabKey, name: N, params?: RouteParams[N]) => {
      // old tab names and tab-root screens map onto the five tabs
      const t: MainTab = ROOT_TAB[name] ?? (isLegacyTab(key) ? LEGACY_TAB[key].tab : key);
      if ((name as RouteName) === 'Ask') {
        name = 'Maya' as N;
      }
      setMounted(m => (m.has(t) ? m : new Set(m).add(t)));
      setTab(t);
      tabRef.current = t;
      if (TAB_ROOTS[t] === name) {
        setStacks(s => ({
          ...s,
          [t]: [makeRoute(name, params as RouteParams[N])],
        }));
      } else {
        setStacks(s => ({
          ...s,
          [t]: [...s[t], makeRoute(name, params as RouteParams[N])],
        }));
      }
    },
    [],
  );

  const pop = useCallback(() => {
    const t = tabRef.current;
    setStacks(s => (s[t].length > 1 ? { ...s, [t]: s[t].slice(0, -1) } : s));
  }, []);

  const popToTop = useCallback(() => {
    const t = tabRef.current;
    setStacks(s => ({ ...s, [t]: s[t].slice(0, 1) }));
  }, []);

  const canGoBack = stacks[tab].length > 1;

  // Android hardware back: close add flow (handled by its Modal) → pop → go Home → exit.
  const stateRef = useRef({ canGoBack, tab });
  stateRef.current = { canGoBack, tab };
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stateRef.current.canGoBack) {
        pop();
        return true;
      }
      if (stateRef.current.tab !== 'home') {
        switchTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [pop, switchTab]);

  const value = useMemo<NavValue>(
    () => ({
      tab,
      stacks,
      mounted,
      switchTab,
      resetTab,
      push,
      pushInTab,
      pop,
      popToTop,
      canGoBack,
      addPayment,
      openAddPayment: (prefill?: AddPaymentPrefill) =>
        setAddPayment(prefill ?? {}),
      closeAddPayment: () => setAddPayment(null),
    }),
    [
      tab,
      stacks,
      mounted,
      switchTab,
      resetTab,
      push,
      pushInTab,
      pop,
      popToTop,
      canGoBack,
      addPayment,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNav(): NavValue {
  const v = useContext(Ctx);
  if (!v) {
    throw new Error('useNav outside NavProvider');
  }
  return v;
}
