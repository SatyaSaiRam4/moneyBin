/**
 * Pass 2 — Sign-in and app lock: plain words, a "How does this work?" guide on sign-in,
 * sign-up in three steps, and a plain "Forgot your PIN?" question on the lock screen.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { appLock } from '../src/native/appLock';
import { resetAuthConfigCache } from '../src/screens/auth/AuthFlow';
import { Onboarding } from '../src/screens/onboarding/Onboarding';
import type { AuthClient } from '../src/state/auth';
import { PrefsProvider } from '../src/state/PrefsContext';
import { SessionProvider } from '../src/state/SessionContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.useFakeTimers();

type R = ReactTestRenderer.ReactTestRenderer;
const text = (tree: R) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string')
    .join(' ');
const byId = (tree: R, id: string) =>
  tree.root
    .findAll(
      n =>
        n.props.testID === id &&
        (typeof n.props.onPress === 'function' ||
          typeof n.props.onChangeText === 'function'),
    )
    .pop()!;
const press = async (tree: R, id: string) => {
  await ReactTestRenderer.act(async () => {
    byId(tree, id).props.onPress();
  });
};
const type = async (tree: R, id: string, v: string) => {
  await ReactTestRenderer.act(async () => {
    byId(tree, id).props.onChangeText(v);
  });
};

function fakeAuth(): AuthClient {
  return {
    config: jest.fn(async () => ({
      google_web_client_id: null,
      email_enabled: true,
      password_min_length: 8,
    })),
    signup: jest.fn(async (email: string) => ({
      status: 'verification_sent' as const,
      email,
    })),
  } as unknown as AuthClient;
}

async function renderLogin(auth: AuthClient) {
  resetAuthConfigCache();
  let tree!: R;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: false }}>
        <SessionProvider initialSession={null} authClient={auth}>
          <ThemeProvider name="dark">
            <Onboarding initialStep="login" onFinish={() => undefined} />
          </ThemeProvider>
        </SessionProvider>
      </PrefsProvider>,
    );
  });
  return tree;
}

test('Sign in: plain subtitle, one big sign-in button and "Try with sample data"', async () => {
  const tree = await renderLogin(fakeAuth());
  const t = text(tree);
  expect(t).toContain('Sign in to see all your money in one place.');
  expect(t).toContain('Try with sample data');
  expect(byId(tree, 'explore-demo')).toBeTruthy();
  expect(byId(tree, 'signin-submit')).toBeTruthy();
  ReactTestRenderer.act(() => tree.unmount());
});

test('Create account in 3 steps: name → email → password', async () => {
  const auth = fakeAuth();
  const tree = await renderLogin(auth);
  await press(tree, 'to-signup');
  expect(text(tree)).toContain('Step 1 of 3');
  expect(text(tree)).toContain('What should we call you?');
  await type(tree, 'signup-name', 'Lakshmi');
  await press(tree, 'signup-next');
  expect(text(tree)).toContain('What is your email?');
  await type(tree, 'signup-email', 'lakshmi@example.com');
  await press(tree, 'signup-next');
  expect(text(tree)).toContain('Make a password');
  await type(tree, 'signup-password', 'garden-roses-9');
  await press(tree, 'signup-submit');
  expect(auth.signup).toHaveBeenCalledWith(
    'lakshmi@example.com',
    'garden-roses-9',
    'Lakshmi',
  );
  expect(text(tree)).toContain('Check your email');
  ReactTestRenderer.act(() => tree.unmount());
});

test('Lock screen: plain words, wrong PIN message, "Forgot your PIN?" asks first', async () => {
  await appLock.setPin('2580');
  let tree!: R;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <App
        initialSession={{ mode: 'demo' }}
        initialPrefs={{ onboarded: true, appLock: true, pinLength: 4 }}
      />,
    );
  });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(text(tree)).toContain('Type your PIN to open it');
  for (const k of ['1', '1', '1', '1']) {
    await ReactTestRenderer.act(async () => {
      tree.root.findAllByProps({ testID: `pin-${k}` })[0].props.onPress();
    });
  }
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(text(tree)).toContain('That PIN is not right. Try again.');
  await press(tree, 'lock-forgot');
  expect(text(tree)).toContain('Forgot your PIN?');
  expect(text(tree)).toContain('Sign out and remove the lock');
  await ReactTestRenderer.act(async () => {
    tree.unmount();
  });
});

test('Onboarding is short: Welcome (3 points) → sign in; sample data goes straight to Home', async () => {
  resetAuthConfigCache();
  const onFinish = jest.fn();
  let tree!: R;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: false }}>
        <SessionProvider initialSession={null} authClient={fakeAuth()}>
          <ThemeProvider name="light">
            <Onboarding initialStep="welcome" onFinish={onFinish} />
          </ThemeProvider>
        </SessionProvider>
      </PrefsProvider>,
    );
  });
  const t = text(tree);
  expect(t).toContain('Your payments are noted for you.');
  expect(t).toContain('See who owes you and whom you owe.');
  expect(t).toContain('Private. Your messages stay on your phone.');
  expect(t).not.toContain('Step 1 of');
  await press(tree, 'welcome-begin');
  expect(byId(tree, 'signin-submit')).toBeTruthy();
  await press(tree, 'explore-demo');
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(onFinish).toHaveBeenCalledWith(null);
  ReactTestRenderer.act(() => tree.unmount());
});
