/**
 * Ask MoneyTrack screens in demo mode: consent gate → allow → ask → cited answer.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider } from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

let navRef: ReturnType<typeof useNav> | null = null;
function Probe() {
  navRef = useNav();
  return null;
}

async function flush() {
  for (let i = 0; i < 5; i++) {
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(600);
    });
  }
}

function allText(tree: ReactTestRenderer.ReactTestRenderer): string {
  return tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string' || typeof c === 'number')
    .join(' ');
}

function press(tree: ReactTestRenderer.ReactTestRenderer, label: string) {
  const node = tree.root.find(
    n => n.props.accessibilityLabel === label && !!n.props.onPress,
  );
  return ReactTestRenderer.act(async () => {
    node.props.onPress();
  });
}

test('Ask MoneyTrack: consent gate, ask, citations, settings', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider
        initial={{ onboarded: true, theme: 'dark', seenGuides: ['ask'] }}
      >
        <SessionProvider initialSession={{ mode: 'demo' }}>
          <ThemeProvider name="dark">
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
  const t = tree!;

  // Home "Ask a question" tile
  await press(t, 'Ask a question. Ask about your money');
  await flush();
  let text = allText(t);
  expect(text).toContain('What we send to Google’s AI');
  expect(text).toContain('What we never send');

  await press(
    t,
    'Yes, turn on questions. You can turn it off any time in Settings',
  );
  await flush();
  text = allText(t);
  expect(text).toContain('Tap a question to ask it');
  expect(text).toContain('Things we noticed');

  await press(t, 'Ask: How much does Sagar K owe me?');
  await flush();
  text = allText(t);
  expect(text).toContain('From your payments');
  expect(text).toContain('Sagar K owes you ₹2,000');
  expect(text).toContain('Where this comes from (tap to open)');

  // citation opens the person
  await press(t, 'Open person: Sagar K · ₹2,000');
  await flush();
  expect(allText(t)).toContain('Everything between you and Sagar K.');

  // Settings → AI assistant
  await ReactTestRenderer.act(async () => {
    navRef!.pushInTab('settings', 'AiSettings');
  });
  await flush();
  text = allText(t);
  expect(text).toContain('Questions are on');
  expect(text).toContain('2 messages saved');
  expect(text).not.toContain("Couldn't load this");

  await ReactTestRenderer.act(async () => {
    t.unmount();
  });
}, 60000);
