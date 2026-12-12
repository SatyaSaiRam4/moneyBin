/**
 * Smoke test: every route renders in demo mode without throwing.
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

test.each(['light', 'dark'] as const)(
  'all screens render (%s theme)',
  async theme => {
    let tree: ReactTestRenderer.ReactTestRenderer | undefined;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true, theme }}>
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
    expect(allText(tree!)).toContain('Recent payments');

    const persons = await resolve(apiRef!.listPersons('Sagar K'));
    const txns = await resolve(apiRef!.listTransactions({ limit: 5 }));

    const visits: [TabKey, RouteName, unknown][] = [
      ['transactions', 'Transactions', undefined],
      ['transactions', 'TransactionDetail', { id: txns.items[0].id }],
      ['people', 'People', undefined],
      ['people', 'PersonDetail', { id: persons[0].id }],
      ['home', 'Review', undefined],
      ['plan', 'Plan', undefined],
      ['plan', 'Budgets', undefined],
      ['plan', 'Goals', undefined],
      ['plan', 'SafeToSpend', undefined],
      ['plan', 'Recurring', undefined],
      ['plan', 'Refunds', undefined],
      ['plan', 'Reports', undefined],
      ['plan', 'Import', undefined],
      ['settings', 'Settings', undefined],
      ['settings', 'Accounts', undefined],
      ['settings', 'Categories', undefined],
      ['settings', 'NotificationSettings', undefined],
      ['settings', 'Consents', undefined],
      ['settings', 'Help', { type: 'missing_payment' }],
      ['settings', 'About', undefined],
      ['settings', 'Account', undefined],
      ['settings', 'Security', undefined],
    ];
    for (const [tab, name, params] of visits) {
      await ReactTestRenderer.act(async () => {
        navRef!.pushInTab(tab, name, params as never);
      });
      await flush();
    }
    const text = allText(tree!);
    expect(text).toContain('Net outgoing is not the same as money owed.');
    expect(text).toContain('Help center');
    expect(text).not.toContain("Couldn't load this");

    // add payment flow opens
    await ReactTestRenderer.act(async () => {
      navRef!.openAddPayment();
    });
    await flush();
    expect(allText(tree!)).toContain('How much money?');
    expect(allText(tree!)).toContain('Step 1 of 7');

    await ReactTestRenderer.act(async () => {
      tree!.unmount();
    });
  },
  60000,
);
