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
  TAB_ROOTS,
  type AddPaymentPrefill,
  type Route,
  type RouteName,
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

type Stacks = Record<TabKey, Route[]>;

interface NavValue {
  tab: TabKey;
  stacks: Stacks;
  /** Tabs that have been visited (mounted lazily). */
  mounted: Set<TabKey>;
  switchTab: (t: TabKey) => void;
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
  transactions: [makeRoute('Transactions', undefined)],
  people: [makeRoute('People', undefined)],
  plan: [makeRoute('Plan', undefined)],
  settings: [makeRoute('Settings', undefined)],
});

export function NavProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTab] = useState<TabKey>('home');
  const [stacks, setStacks] = useState<Stacks>(initialStacks);
  const [mounted, setMounted] = useState<Set<TabKey>>(new Set(['home']));
  const [addPayment, setAddPayment] = useState<AddPaymentPrefill | null>(null);

  const switchTab = useCallback((t: TabKey) => {
    setMounted(m => (m.has(t) ? m : new Set(m).add(t)));
    setTab(prev => {
      if (prev === t) {
        // re-tapping the active tab pops to its root
        setStacks(s => ({ ...s, [t]: s[t].slice(0, 1) }));
      }
      return t;
    });
  }, []);

  const tabRef = useRef(tab);
  tabRef.current = tab;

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
    <N extends RouteName>(t: TabKey, name: N, params?: RouteParams[N]) => {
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
