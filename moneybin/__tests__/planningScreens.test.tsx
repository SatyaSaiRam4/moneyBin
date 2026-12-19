/**
 * Insights & planning screens render in demo mode (both themes, privacy on/off).
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type { Api } from '../src/api/Api';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import type { RouteName, TabKey } from '../src/navigation/routes';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider, useSession } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

let navRef: ReturnType<typeof useNav> | null = null;
let apiRef: Api | null = null;
function Probe() {
  navRef = useNav();
  apiRef = useSession().api;
  return null;
}

async function flush() {
  for (let i = 0; i < 4; i++) {
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(600);
    });
  }
}

async function resolve<T>(p: Promise<T>): Promise<T> {
  let out: T | undefined;
  p.then(v => {
    out = v;
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(500);
  });
  await ReactTestRenderer.act(async () => {});
  return out as T;
}

function allText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' ');
}

test.each([
  ['dark', false],
  ['light', true],
] as const)(
  'insights screens render (%s theme, privacy %s)',
  async (theme, privacyMode) => {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true, theme, privacyMode }}>
          <SessionProvider initialSession={{ mode: 'demo' }}>
            <ThemeProvider name={theme}>
              <DataProvider>
                <ToastProvider>
                  <MainApp>
                    <Probe />
                  </MainApp>
                </ToastProvider>
              </DataProvider>
            </ThemeProvider>
          </SessionProvider>
        </PrefsProvider>,
      );
    });
    await flush();
    // charts, dues and record checks sit behind "See more" on Home
    await ReactTestRenderer.act(async () => {
      tree!.root
        .findAllByProps({ testID: 'home-see-more' })
        .find(n => typeof n.props.onPress === 'function')!
        .props.onPress();
    });
    expect(allText(tree!)).toContain('Bills coming up');
    const txns = await resolve(apiRef!.listTransactions({ limit: 50 }));
    const uncategorised = txns.items.find(t => !t.category_id)!;
    const visits: [TabKey, RouteName, unknown][] = [
      ['transactions', 'TransactionDetail', { id: uncategorised.id }],
      ['home', 'Review', undefined],
      ['plan', 'Plan', undefined],
      ['plan', 'Forecast', undefined],
      ['plan', 'ComparePeriods', undefined],
      ['plan', 'AnnualSummary', undefined],
      ['plan', 'MoneyLeaks', undefined],
      ['plan', 'Subscriptions', undefined],
      ['plan', 'UpcomingDues', undefined],
      ['plan', 'EmergencyFund', undefined],
      ['plan', 'NetWorth', undefined],
      ['plan', 'PlanningSettings', undefined],
      ['plan', 'Budgets', undefined],
      ['plan', 'Goals', undefined],
    ];
    for (const [tab, name, params] of visits) {
      await ReactTestRenderer.act(async () => {
        navRef!.pushInTab(tab, name, params as never);
      });
      await flush();
    }
    const text = allText(tree!);
    expect(text).not.toContain("Couldn't load this");
    for (const s of [
      'Will my money last?',
      'Compare with before',
      'Your year',
      'Small spends that add up',
      'Repeating payments we found',
      'Spotify India',
      'Bills coming up',
      'Emergency money',
      'What I own and owe',
      'Salary day and learning',
      'Types of spending we learned',
      'Learned from your choices',
      'How we worked this out',
    ]) {
      expect(text).toContain(s);
    }
    // server-written sentences and insight captions never leak amounts in privacy mode
    const sentences =
      /(You spent|Looks like salary|Paid \d+ times|small payments)[^.]*₹\d|₹\d[\d,]*\/month plan/;
    if (privacyMode) {
      expect(text).not.toMatch(sentences);
    } else {
      expect(text).toMatch(sentences);
    }
    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  },
  30000,
);
