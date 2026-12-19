/**
 * Test helper for pass-2 simple-UI tests: renders the whole app in demo mode and gives small
 * helpers to move between screens, press big buttons by testID and type into fields.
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

type R = ReactTestRenderer.ReactTestRenderer;

export interface Harness {
  tree: R;
  nav: ReturnType<typeof useNav>;
  api: Api;
  flush: () => Promise<void>;
  text: () => string;
  press: (testID: string) => Promise<void>;
  pressText: (label: string) => Promise<void>;
  type: (testID: string, value: string) => Promise<void>;
  has: (testID: string) => boolean;
  go: (tab: TabKey, name: RouteName, params?: unknown) => Promise<void>;
  settle: <T>(p: Promise<T>) => Promise<T>;
  unmount: () => Promise<void>;
}

export async function renderApp(
  prefs: Record<string, unknown> = {},
  theme: 'dark' | 'light' = 'dark',
): Promise<Harness> {
  let navRef: ReturnType<typeof useNav> | null = null;
  let apiRef: Api | null = null;
  function Probe() {
    navRef = useNav();
    apiRef = useSession().api;
    return null;
  }
  let tree!: R;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: true, theme, ...prefs } as never}>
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
  const flush = async () => {
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(600);
      });
    }
  };
  const text = () =>
    tree.root
      .findAll(n => (n.type as unknown) === 'Text')
      .map(n => n.props.children)
      .flat(Infinity)
      .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
      .join(' ');
  const pressables = (testID: string) =>
    tree.root
      .findAllByProps({ testID })
      .filter(n => typeof n.props.onPress === 'function');
  const press = async (testID: string) => {
    const n = pressables(testID).pop();
    if (!n) {
      throw new Error(`no pressable with testID ${testID}`);
    }
    await ReactTestRenderer.act(async () => {
      n.props.onPress();
    });
    await flush();
  };
  const pressText = async (label: string) => {
    const n = tree.root
      .findAll(
        x =>
          typeof x.props.onPress === 'function' &&
          typeof x.props.accessibilityLabel === 'string' &&
          x.props.accessibilityLabel.includes(label),
      )
      .pop();
    if (!n) {
      throw new Error(`no pressable labelled ${label}`);
    }
    await ReactTestRenderer.act(async () => {
      n.props.onPress();
    });
    await flush();
  };
  const type = async (testID: string, value: string) => {
    const n = tree.root
      .findAllByProps({ testID })
      .find(x => typeof x.props.onChangeText === 'function');
    if (!n) {
      throw new Error(`no text field with testID ${testID}`);
    }
    await ReactTestRenderer.act(async () => {
      n.props.onChangeText(value);
    });
    await flush();
  };
  const settle = async <T,>(p: Promise<T>): Promise<T> => {
    let out: T | undefined;
    p.then(v => {
      out = v;
    });
    for (let i = 0; i < 3; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(500);
      });
    }
    return out as T;
  };
  await flush();
  return {
    tree,
    get nav() {
      return navRef!;
    },
    api: apiRef!,
    flush,
    text,
    press,
    pressText,
    type,
    has: (testID: string) => pressables(testID).length > 0,
    go: async (tab, name, params) => {
      await ReactTestRenderer.act(async () => {
        navRef!.pushInTab(tab, name, params as never);
      });
      await flush();
    },
    settle,
    unmount: async () => {
      await ReactTestRenderer.act(async () => {
        tree.unmount();
      });
    },
  };
}
