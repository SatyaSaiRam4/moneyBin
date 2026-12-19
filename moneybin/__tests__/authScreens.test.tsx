import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { ApiError } from '../src/api/client';
import { MainApp } from '../src/navigation/AppNavigator';
import { useNav } from '../src/navigation/NavContext';
import {
  applyBackspace,
  applyCodeInput,
  CodeInput,
  emptyCode,
} from '../src/screens/auth/CodeInput';
import { resetAuthConfigCache } from '../src/screens/auth/AuthFlow';
import { Onboarding } from '../src/screens/onboarding/Onboarding';
import type { AuthClient, AuthUser, TokenPair } from '../src/state/auth';
import { DataProvider } from '../src/state/DataContext';
import { PrefsProvider } from '../src/state/PrefsContext';
import {
  SessionProvider,
  useSession,
  type Session,
} from '../src/state/SessionContext';
import { ToastProvider } from '../src/state/ToastContext';
import { ThemeProvider } from '../src/theme';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const mockGoogle = { supported: false };
jest.mock('../src/native/googleSignIn', () => {
  const actual = jest.requireActual('../src/native/googleSignIn');
  return {
    ...actual,
    googleSignIn: {
      isSupported: () => mockGoogle.supported,
      signIn: jest.fn(async () => 'google-id-token'),
      signOut: jest.fn(async () => undefined),
    },
  };
});

jest.useFakeTimers();

const user: AuthUser = {
  id: 'u1',
  email: 'asha@example.com',
  name: 'Asha',
  email_verified: true,
  providers: ['password', 'google'],
  avatar_url: null,
};
const pair: TokenPair = {
  access_token: 'a1',
  refresh_token: 'r1',
  token_type: 'bearer',
  expires_in: 900,
  user,
};

function fakeAuth(overrides: Partial<AuthClient> = {}): AuthClient {
  const ok = async () => ({ status: 'sent' as const });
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
    verifyEmail: jest.fn(async () => pair),
    resendCode: jest.fn(ok),
    login: jest.fn(async () => pair),
    google: jest.fn(async () => pair),
    forgotPassword: jest.fn(ok),
    resetPassword: jest.fn(async () => pair),
    refresh: jest.fn(async () => pair),
    logout: jest.fn(async () => ({ status: 'ok' as const })),
    me: jest.fn(async () => user),
    updateMe: jest.fn(async (p: { name: string }) => ({ ...user, ...p })),
    changePassword: jest.fn(async () => ({ status: 'ok' as const })),
    ...overrides,
  } as AuthClient;
}

let sessionRef: Session | null = null;
function SessionProbe() {
  sessionRef = useSession().session;
  return null;
}

async function renderLogin(auth: AuthClient) {
  let tree!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(
      <PrefsProvider initial={{ onboarded: false }}>
        <SessionProvider initialSession={null} authClient={auth}>
          <ThemeProvider name="dark">
            <SessionProbe />
            <Onboarding initialStep="login" onFinish={() => undefined} />
          </ThemeProvider>
        </SessionProvider>
      </PrefsProvider>,
    );
  });
  return tree;
}

const text = (tree: ReactTestRenderer.ReactTestRenderer) =>
  tree.root
    .findAll(n => (n.type as unknown) === 'Text')
    .map(n => n.props.children)
    .flat(Infinity)
    .filter((c: unknown) => typeof c === 'string')
    .join(' ');

const byId = (tree: ReactTestRenderer.ReactTestRenderer, id: string) =>
  tree.root.find(
    n =>
      n.props.testID === id &&
      (typeof n.props.onPress === 'function' ||
        typeof n.props.onChangeText === 'function'),
  );

async function press(tree: ReactTestRenderer.ReactTestRenderer, id: string) {
  await ReactTestRenderer.act(async () => {
    byId(tree, id).props.onPress();
  });
}

async function type(
  tree: ReactTestRenderer.ReactTestRenderer,
  id: string,
  value: string,
) {
  await ReactTestRenderer.act(async () => {
    byId(tree, id).props.onChangeText(value);
  });
}

beforeEach(() => {
  resetAuthConfigCache();
  mockGoogle.supported = false;
  sessionRef = null;
});

describe('code input logic', () => {
  test('typing advances focus', () => {
    const r = applyCodeInput(emptyCode(), 0, '4');
    expect(r.digits).toEqual(['4', '', '', '', '', '']);
    expect(r.focus).toBe(1);
    expect(applyCodeInput(r.digits, 5, '9').focus).toBe(5);
  });

  test('typing into a filled box keeps the new digit', () => {
    const digits = ['1', '2', '', '', '', ''];
    expect(applyCodeInput(digits, 1, '27').digits[1]).toBe('7');
    expect(applyCodeInput(digits, 1, '72').digits[1]).toBe('7');
  });

  test('pasting a full code fills every box from the first', () => {
    const r = applyCodeInput(emptyCode(), 3, ' 123-456 ');
    expect(r.digits).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(r.focus).toBe(5);
  });

  test('pasting a partial run fills from the current box', () => {
    const r = applyCodeInput(emptyCode(), 2, '789');
    expect(r.digits).toEqual(['', '', '7', '8', '9', '']);
    expect(r.focus).toBe(5);
  });

  test('non-digits are ignored and deleting clears', () => {
    expect(applyCodeInput(emptyCode(), 0, 'a').digits[0]).toBe('');
    const r = applyCodeInput(['1', '2', '', '', '', ''], 1, '');
    expect(r.digits[1]).toBe('');
    expect(r.focus).toBe(1);
  });

  test('backspace on an empty box moves back', () => {
    expect(applyBackspace(['1', '', '', '', '', ''], 1)).toEqual({
      digits: ['', '', '', '', '', ''],
      focus: 0,
    });
    expect(applyBackspace(['1', '2', '', '', '', ''], 1)).toBeNull();
    expect(applyBackspace(emptyCode(), 0)).toBeNull();
  });

  test('CodeInput renders six numeric boxes and completes on paste', async () => {
    const onComplete = jest.fn();
    let value = emptyCode();
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <ThemeProvider name="dark">
          <CodeInput
            value={value}
            onChange={d => {
              value = d;
            }}
            onComplete={onComplete}
          />
        </ThemeProvider>,
      );
    });
    const boxes = tree.root.findAll(n => (n.type as unknown) === 'TextInput');
    expect(boxes).toHaveLength(6);
    expect(boxes[0].props.keyboardType).toBe('number-pad');
    await ReactTestRenderer.act(async () => {
      boxes[0].props.onChangeText('654321');
    });
    expect(value).toEqual(['6', '5', '4', '3', '2', '1']);
    expect(onComplete).toHaveBeenCalledWith('654321');
  });
});

describe('auth screens', () => {
  test('sign in renders; Google button hidden without a client ID', async () => {
    const auth = fakeAuth();
    const tree = await renderLogin(auth);
    const t = text(tree);
    expect(t).toContain('Welcome back');
    expect(t).toContain('Forgot password?');
    expect(t).toContain('Create account');
    expect(t).toContain('Try with sample data');
    expect(auth.config).toHaveBeenCalled();
    expect(tree.root.findAll(n => n.props.testID === 'google-sign-in')).toEqual(
      [],
    );
  });

  test('inline field errors before any request', async () => {
    const auth = fakeAuth();
    const tree = await renderLogin(auth);
    await press(tree, 'signin-submit');
    expect(text(tree)).toContain('Enter a valid email address');
    expect(text(tree)).toContain('Enter your password');
    expect(auth.login).not.toHaveBeenCalled();
  });

  test('successful sign in continues onboarding to Set up tracking', async () => {
    const auth = fakeAuth();
    const tree = await renderLogin(auth);
    await type(tree, 'signin-email', 'asha@example.com');
    await type(tree, 'signin-password', 'secret123');
    await press(tree, 'signin-submit');
    expect(auth.login).toHaveBeenCalledWith('asha@example.com', 'secret123');
    expect(sessionRef?.mode).toBe('real');
    expect(text(tree)).toContain('Set up tracking');
  });

  test('wrong password shows a server error', async () => {
    const auth = fakeAuth({
      login: jest.fn(async () => {
        throw new ApiError('invalid_credentials', 'bad', 401);
      }),
    });
    const tree = await renderLogin(auth);
    await type(tree, 'signin-email', 'asha@example.com');
    await type(tree, 'signin-password', 'nope');
    await press(tree, 'signin-submit');
    expect(text(tree)).toContain("That email and password don't match.");
    expect(sessionRef).toBeNull();
  });

  test('unverified login routes to verify; bad code then good code', async () => {
    const verifyEmail = jest
      .fn()
      .mockRejectedValueOnce(new ApiError('invalid_code', 'bad', 400))
      .mockResolvedValueOnce(pair);
    const auth = fakeAuth({
      login: jest.fn(async () => {
        throw new ApiError('email_not_verified', 'verify', 403);
      }),
      verifyEmail,
    });
    const tree = await renderLogin(auth);
    await type(tree, 'signin-email', 'asha@example.com');
    await type(tree, 'signin-password', 'secret123');
    await press(tree, 'signin-submit');
    expect(text(tree)).toContain('Check your email');
    expect(text(tree)).toContain('Send again in 1:00');

    await type(tree, 'code-box-0', '111111');
    expect(verifyEmail).toHaveBeenCalledWith('asha@example.com', '111111');
    expect(text(tree)).toContain("That code isn't right");
    expect(byId(tree, 'code-box-0').props.value).toBe('');

    await type(tree, 'code-box-0', '123456');
    expect(sessionRef?.mode).toBe('real');
  });

  test('resend countdown, then rate limit message', async () => {
    const auth = fakeAuth({
      signup: jest.fn(async () => ({
        status: 'verification_sent' as const,
        email: 'n@x.io',
      })),
      resendCode: jest.fn(async () => {
        throw new ApiError('rate_limited', 'Request failed (429)', 429);
      }),
    });
    const tree = await renderLogin(auth);
    await press(tree, 'to-signup');
    expect(text(tree)).toContain('Create your account');
    expect(text(tree)).toContain('Step 1 of 3');
    await press(tree, 'signup-next');
    expect(text(tree)).toContain('Tell us what to call you');
    await type(tree, 'signup-name', 'Nia');
    await press(tree, 'signup-next');
    expect(text(tree)).toContain('Step 2 of 3');
    await type(tree, 'signup-email', 'not-an-email');
    await press(tree, 'signup-next');
    expect(text(tree)).toContain('Enter a valid email address');
    await type(tree, 'signup-email', 'n@x.io');
    await press(tree, 'signup-next');
    expect(text(tree)).toContain('Step 3 of 3');
    await type(tree, 'signup-password', 'short');
    expect(text(tree)).toContain('3 more characters');
    await type(tree, 'signup-password', 'long-enough-1');
    await press(tree, 'signup-submit');
    expect(auth.signup).toHaveBeenCalledWith('n@x.io', 'long-enough-1', 'Nia');
    expect(text(tree)).toContain('Check your email');
    for (let i = 0; i < 61; i++) {
      await ReactTestRenderer.act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    await press(tree, 'resend-code');
    expect(auth.resendCode).toHaveBeenCalledWith('n@x.io', 'verify_email');
    expect(text(tree)).toContain('Too many attempts');
    expect(text(tree)).toContain('Send again in');
  });

  test('email already registered shows inline error', async () => {
    const auth = fakeAuth({
      signup: jest.fn(async () => {
        throw new ApiError('email_taken', 'taken', 409);
      }),
    });
    const tree = await renderLogin(auth);
    await press(tree, 'to-signup');
    await type(tree, 'signup-name', 'Nia');
    await press(tree, 'signup-next');
    await type(tree, 'signup-email', 'n@x.io');
    await press(tree, 'signup-next');
    await type(tree, 'signup-password', 'long-enough-1');
    await press(tree, 'signup-submit');
    // Taken email: back on the email step with a plain message.
    expect(text(tree)).toContain('Step 2 of 3');
    expect(text(tree)).toContain('This email already has an account');
    expect(text(tree)).toContain('Sign in instead');
  });

  test('forgot password → code + new password → signed in', async () => {
    const auth = fakeAuth();
    const tree = await renderLogin(auth);
    await press(tree, 'forgot-link');
    expect(text(tree)).toContain('Reset your password');
    await type(tree, 'forgot-email', 'asha@example.com');
    await press(tree, 'forgot-submit');
    expect(auth.forgotPassword).toHaveBeenCalledWith('asha@example.com');
    expect(text(tree)).toContain('Choose a new password');
    await type(tree, 'code-box-0', '246810');
    await type(tree, 'reset-password', 'brand-new-pass');
    await press(tree, 'reset-submit');
    expect(auth.resetPassword).toHaveBeenCalledWith(
      'asha@example.com',
      '246810',
      'brand-new-pass',
    );
    expect(sessionRef?.mode).toBe('real');
  });

  test('offline sign in shows a calm offline message', async () => {
    const auth = fakeAuth({
      login: jest.fn(async () => {
        throw new ApiError('network', 'offline');
      }),
    });
    const tree = await renderLogin(auth);
    await type(tree, 'signin-email', 'asha@example.com');
    await type(tree, 'signin-password', 'x');
    await press(tree, 'signin-submit');
    expect(text(tree)).toContain("You're offline");
  });

  test('slow server shows the waking-up hint after 5 s', async () => {
    let resolve!: (p: TokenPair) => void;
    const auth = fakeAuth({
      login: jest.fn(
        () =>
          new Promise<TokenPair>(r => {
            resolve = r;
          }),
      ),
    });
    const tree = await renderLogin(auth);
    await type(tree, 'signin-email', 'asha@example.com');
    await type(tree, 'signin-password', 'x');
    await press(tree, 'signin-submit');
    expect(text(tree)).not.toContain('Connecting…');
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(5100);
    });
    expect(text(tree)).toContain('Connecting…');
    await ReactTestRenderer.act(async () => {
      resolve(pair);
    });
    expect(sessionRef?.mode).toBe('real');
  });

  test('Google button shows with a client ID and signs in', async () => {
    mockGoogle.supported = true;
    const auth = fakeAuth({
      config: jest.fn(async () => ({
        google_web_client_id: 'web-123.apps.googleusercontent.com',
        email_enabled: true,
        password_min_length: 8,
      })),
    });
    const tree = await renderLogin(auth);
    expect(text(tree)).toContain('Continue with Google');
    await press(tree, 'google-sign-in');
    const { googleSignIn } = require('../src/native/googleSignIn');
    expect(googleSignIn.signIn).toHaveBeenCalledWith(
      'web-123.apps.googleusercontent.com',
    );
    expect(auth.google).toHaveBeenCalledWith('google-id-token');
    expect(sessionRef?.mode).toBe('real');
  });
});

describe('account screen', () => {
  let navRef: ReturnType<typeof useNav> | null = null;
  function NavProbe() {
    navRef = useNav();
    return null;
  }
  /** Mirrors App's Root: the main app only exists while signed in. */
  function Gate({ children }: { children: React.ReactNode }) {
    return useSession().session ? <>{children}</> : null;
  }

  test('shows account details, edits name, signs out', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('offline in tests');
    }) as unknown as typeof fetch;
    const auth = fakeAuth();
    const session: Session = {
      mode: 'real',
      access_token: 'a1',
      refresh_token: 'r1',
      expires_at: Date.now() + 900_000,
      user,
    };
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <PrefsProvider initial={{ onboarded: true }}>
          <SessionProvider initialSession={session} authClient={auth}>
            <ThemeProvider name="dark">
              <SessionProbe />
              <Gate>
                <DataProvider>
                  <ToastProvider>
                    <MainApp>
                      <NavProbe />
                    </MainApp>
                  </ToastProvider>
                </DataProvider>
              </Gate>
            </ThemeProvider>
          </SessionProvider>
        </PrefsProvider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      navRef!.pushInTab('settings', 'Account', undefined);
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(3000);
    });
    const t = text(tree);
    expect(t).toContain('asha@example.com');
    expect(t).toContain('✓ Email checked');
    expect(t).toContain('Email and password');
    expect(t).toContain('Google');
    expect(t).toContain('Change password');

    await type(tree, 'account-name', 'Asha R');
    await press(tree, 'account-save-name');
    expect(auth.updateMe).toHaveBeenCalledWith({ name: 'Asha R' });

    await type(tree, 'account-current-password', 'old-pass');
    await type(tree, 'account-new-password', 'new-pass-123');
    await press(tree, 'account-change-password');
    expect(auth.changePassword).toHaveBeenCalledWith(
      'old-pass',
      'new-pass-123',
    );

    await press(tree, 'account-sign-out');
    const confirms = tree.root.findAll(
      n =>
        n.props.accessibilityLabel === 'Sign out' &&
        n.props.accessibilityRole === 'button' &&
        typeof n.props.onPress === 'function' &&
        n.props.testID !== 'account-sign-out',
    );
    // the sheet's confirm button is rendered last
    const confirm = confirms[confirms.length - 1];
    await ReactTestRenderer.act(async () => {
      confirm.props.onPress();
    });
    expect(sessionRef).toBeNull();
    expect(auth.logout).toHaveBeenCalledWith('r1');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
    globalThis.fetch = realFetch;
  }, 30000);
});
