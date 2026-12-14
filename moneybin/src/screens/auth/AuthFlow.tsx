import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ApiError } from '../../api/client';
import {
  BigActionButton,
  Card,
  HowItWorks,
  InfoNote,
  StepButtons,
  StepHeader,
  TextField,
} from '../../components';
import { googleSignIn, GoogleSignInError } from '../../native/googleSignIn';
import {
  authErrorMessage,
  isValidEmail,
  PASSWORD_MIN,
  RESEND_COOLDOWN_S,
  SLOW_HINT_MS,
  type AuthConfig,
} from '../../state/auth';
import type { TFunction } from '../../i18n';
import { useT } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { MIN_TOUCH, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';
import { CodeInput, CODE_LENGTH, emptyCode } from './CodeInput';
import { GoogleButton } from './GoogleButton';
import { PhoneSignIn } from './PhoneSignIn';

export type AuthView =
  | 'signin'
  | 'signup'
  | 'verify'
  | 'forgot'
  | 'reset'
  | 'phone';

const codeOf = (e: unknown): string | undefined =>
  (e as ApiError | undefined)?.code;

const AUTH_ERR_KEYS = {
  network: 'auth.err.network',
  timeout: 'auth.err.timeout',
  invalid_credentials: 'auth.err.invalidCredentials',
  email_taken: 'auth.err.emailTaken',
  email_not_verified: 'auth.err.notVerified',
  invalid_code: 'auth.err.invalidCode',
  rate_limited: 'auth.err.rateLimited',
  email_send_failed: 'auth.err.sendFailed',
  server: 'auth.err.server',
  phone_not_configured: 'auth.err.phoneOff',
  sms_send_failed: 'auth.err.smsFailed',
  identity_in_use: 'auth.err.identityInUse',
  last_identity: 'auth.err.lastIdentity',
  reauth_required: 'auth.err.reauth',
  challenge_expired: 'auth.err.challengeExpired',
  device_revoked: 'auth.err.deviceRevoked',
} as const;

const GENERIC_ERR = 'Something went wrong. Please try again.';
const RATE_LIMIT_ERR = 'Too many attempts. Please wait a minute and try again.';

/** Localized auth error; server-provided detail (e.g. rate-limit wait) is kept as-is. */
export function authError(e: unknown, t: TFunction): string {
  const msg = authErrorMessage(e);
  const code = codeOf(e);
  if (code && code in AUTH_ERR_KEYS) {
    if (code === 'rate_limited' && msg !== RATE_LIMIT_ERR) {
      return msg;
    }
    return t(AUTH_ERR_KEYS[code as keyof typeof AUTH_ERR_KEYS]);
  }
  return msg === GENERIC_ERR ? t('auth.err.generic') : msg;
}

// ---------------- hooks ----------------

/** True once `busy` has lasted longer than `ms` (Render cold start). */
export function useSlowHint(busy: boolean, ms = SLOW_HINT_MS): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [busy, ms]);
  return slow;
}

/** Seconds left before another code may be requested. */
function useCountdown(initial: number) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) {
      return;
    }
    const t = setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, restart: () => setLeft(RESEND_COOLDOWN_S) };
}

let cachedConfig: AuthConfig | null = null;

/** GET /v1/auth/config once per app run (also wakes a sleeping server). */
function useAuthConfig(): AuthConfig | null {
  const { auth } = useSession();
  const [config, setConfig] = useState<AuthConfig | null>(cachedConfig);
  useEffect(() => {
    if (cachedConfig) {
      return;
    }
    let alive = true;
    auth
      .config()
      .then(c => {
        cachedConfig = c;
        if (alive) {
          setConfig(c);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [auth]);
  return config;
}

/** Test hook: forget the cached /config response. */
export function resetAuthConfigCache() {
  cachedConfig = null;
}

// ---------------- small pieces ----------------

function LinkText({
  label,
  onPress,
  testID,
  align = 'center',
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  align?: 'center' | 'flex-end' | 'flex-start';
}) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      style={[styles.link, { alignSelf: align }]}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

function ShowHide({
  shown,
  onToggle,
}: {
  shown: boolean;
  onToggle: () => void;
}) {
  const styles = useStyles(makeStyles);
  const t = useT();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={
        shown ? t('auth.hidePassword') : t('auth.showPassword')
      }
      hitSlop={10}
      style={styles.showHide}
    >
      <Text style={styles.showHideText}>
        {shown ? t('auth.hide') : t('auth.show')}
      </Text>
    </Pressable>
  );
}

function WakingHint({ visible }: { visible: boolean }) {
  const styles = useStyles(makeStyles);
  const t = useT();
  if (!visible) {
    return null;
  }
  return (
    <Text style={styles.waking} accessibilityLiveRegion="polite">
      {t('auth.waking')}
    </Text>
  );
}

function Divider({ label }: { label: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.orRow}>
      <View style={styles.orLine} />
      <Text style={styles.orText}>{label}</Text>
      <View style={styles.orLine} />
    </View>
  );
}

export function passwordStrength(pw: string): 0 | 1 | 2 | 3 {
  if (pw.length < PASSWORD_MIN) {
    return pw.length ? 1 : 0;
  }
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r =>
    r.test(pw),
  ).length;
  return pw.length >= 12 && classes >= 3 ? 3 : classes >= 2 ? 2 : 1;
}

function StrengthMeter({ password }: { password: string }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const s = passwordStrength(password);
  const tone = [
    colors.surface3,
    colors.moneyOut,
    colors.warning,
    colors.moneyIn,
  ][s];
  const label =
    password.length === 0
      ? t('auth.pw.atLeast', { n: PASSWORD_MIN })
      : password.length < PASSWORD_MIN
      ? t(
          PASSWORD_MIN - password.length === 1
            ? 'auth.pw.more.one'
            : 'auth.pw.more.other',
          { n: PASSWORD_MIN - password.length },
        )
      : s === 3
      ? t('auth.pw.strong')
      : s === 2
      ? t('auth.pw.good')
      : t('auth.pw.okay');
  return (
    <View style={styles.strength}>
      <View style={styles.strengthBars}>
        {[1, 2, 3].map(i => (
          <View
            key={i}
            style={[
              styles.strengthBar,
              { backgroundColor: i <= s ? tone : colors.surface3 },
            ]}
          />
        ))}
      </View>
      <Text style={styles.strengthText}>{label}</Text>
    </View>
  );
}

// ---------------- flow ----------------

/** Sign in / create account / verify / reset — lives in the onboarding login step. */
export function AuthFlow({
  initialView = 'signin',
}: {
  initialView?: AuthView;
}) {
  const [view, setView] = useState<AuthView>(initialView);
  const [email, setEmail] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const config = useAuthConfig();
  const t = useT();

  const go = (v: AuthView, msg: string | null = null) => {
    setNotice(msg);
    setView(v);
  };

  switch (view) {
    case 'signup':
      return (
        <SignUp
          email={email}
          setEmail={setEmail}
          config={config}
          onSent={() => go('verify')}
          onSignIn={() => go('signin')}
        />
      );
    case 'verify':
      return (
        <Verify email={email} notice={notice} onBack={() => go('signin')} />
      );
    case 'forgot':
      return (
        <Forgot
          email={email}
          setEmail={setEmail}
          onSent={() => go('reset')}
          onBack={() => go('signin')}
        />
      );
    case 'reset':
      return <Reset email={email} onBack={() => go('forgot')} />;
    case 'phone':
      return <PhoneSignIn config={config} onBack={() => go('signin')} />;
    default:
      return (
        <SignIn
          email={email}
          setEmail={setEmail}
          config={config}
          notice={notice}
          onUnverified={() => go('verify', t('auth.notVerifiedNotice'))}
          onForgot={() => go('forgot')}
          onSignUp={() => go('signup')}
          onPhone={() => go('phone')}
        />
      );
  }
}

function SignIn({
  email,
  setEmail,
  config,
  notice,
  onUnverified,
  onForgot,
  onSignUp,
  onPhone,
}: {
  email: string;
  setEmail: (v: string) => void;
  config: AuthConfig | null;
  notice: string | null;
  onUnverified: () => void;
  onForgot: () => void;
  onSignUp: () => void;
  onPhone?: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const t = useT();
  const { signIn, signInWithGoogle, startDemo } = useSession();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState<null | 'email' | 'google'>(null);
  const [error, setError] = useState<string | null>(null);
  const slow = useSlowHint(busy !== null);

  const emailErr =
    submitted && !isValidEmail(email) ? t('auth.err.email') : null;
  const pwErr = submitted && !password ? t('auth.err.password') : null;
  const googleClientId = config?.google_web_client_id ?? null;
  const showGoogle = !!googleClientId && googleSignIn.isSupported();

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (!isValidEmail(email) || !password) {
      return;
    }
    setBusy('email');
    try {
      await signIn(email, password);
    } catch (e) {
      if (codeOf(e) === 'email_not_verified') {
        onUnverified();
        return;
      }
      setError(authError(e, t));
    } finally {
      setBusy(null);
    }
  };

  const google = async () => {
    if (!googleClientId) {
      return;
    }
    setError(null);
    setBusy('google');
    try {
      await signInWithGoogle(googleClientId);
    } catch (e) {
      if (!(e instanceof GoogleSignInError && e.code === 'CANCELLED')) {
        setError(authError(e, t));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('auth.welcomeBack')}
      </Text>
      <Text style={styles.p}>{t('auth.signInSub')}</Text>
      <View style={styles.guide}>
        <HowItWorks
          guide={{
            key: 'signin',
            steps: [
              { glyph: '✉️', text: t('au.guide.1') },
              { glyph: '❓', text: t('au.guide.2') },
              { glyph: '🆕', text: t('au.guide.3') },
            ],
          }}
        />
      </View>
      {notice ? <InfoNote tone="gold" text={notice} /> : null}

      {showGoogle ? (
        <>
          <GoogleButton
            onPress={google}
            loading={busy === 'google'}
            disabled={busy === 'email'}
          />
          <Divider label={t('auth.orEmail')} />
        </>
      ) : null}
      {config?.phone_enabled && onPhone ? (
        <BigActionButton
          glyph="📱"
          label={t('phone.useMobile')}
          hint={t('phone.useMobileHint')}
          variant="secondary"
          onPress={onPhone}
          disabled={busy !== null}
          style={styles.mbL}
          testID="signin-phone"
        />
      ) : null}

      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="you@example.com"
        error={emailErr}
        testID="signin-email"
      />
      <TextField
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!shown}
        autoCapitalize="none"
        error={pwErr}
        right={<ShowHide shown={shown} onToggle={() => setShown(s => !s)} />}
        onSubmitEditing={submit}
        testID="signin-password"
        style={styles.mb0}
      />
      <LinkText
        label={t('auth.forgot')}
        onPress={onForgot}
        align="flex-end"
        testID="forgot-link"
      />
      {error ? <InfoNote tone="warning" text={error} /> : null}
      <BigActionButton
        glyph="🔑"
        label={t('login.title')}
        onPress={submit}
        loading={busy === 'email'}
        disabled={busy === 'google'}
        style={styles.mtL}
        testID="signin-submit"
      />
      <WakingHint visible={slow} />
      <View style={styles.switchRow}>
        <Text style={styles.switchText}>{t('auth.newHere')}</Text>
        <LinkText
          label={t('login.signup')}
          onPress={onSignUp}
          testID="to-signup"
        />
      </View>

      <Card style={styles.demoCard}>
        <Text style={[type.heading, { color: colors.text }]}>
          {t('auth.justLooking')}
        </Text>
        <Text
          style={[
            type.small,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          {t('login.demoSub')}
        </Text>
        <BigActionButton
          glyph="👀"
          label={t('login.demo')}
          variant="secondary"
          onPress={startDemo}
          style={styles.mtL}
          testID="explore-demo"
        />
      </Card>
    </>
  );
}

function SignUp({
  email,
  setEmail,
  config,
  onSent,
  onSignIn,
}: {
  email: string;
  setEmail: (v: string) => void;
  config: AuthConfig | null;
  onSent: () => void;
  onSignIn: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { signUp } = useSession();
  const t = useT();
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const slow = useSlowHint(busy);
  const min = config?.password_min_length ?? PASSWORD_MIN;

  const [step, setStep] = useState(0);
  const [tried, setTried] = useState([false, false, false]);
  const nameErr = tried[0] && !name.trim() ? t('auth.err.name') : null;
  const emailErr = taken
    ? t('auth.err.taken')
    : tried[1] && !isValidEmail(email)
    ? t('auth.err.email')
    : null;
  const pwErr =
    submitted && password.length < min ? t('auth.err.pwMin', { n: min }) : null;

  /** "Next" checks this step first and explains what is missing instead of greying out. */
  const next = () => {
    setTried(v => v.map((x, i) => (i === step ? true : x)));
    if (step === 0 && !name.trim()) {
      return;
    }
    if (step === 1 && !isValidEmail(email)) {
      return;
    }
    setStep(step + 1);
  };

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    setTaken(false);
    if (!name.trim()) {
      setTried([true, true, true]);
      setStep(0);
      return;
    }
    if (!isValidEmail(email)) {
      setTried([true, true, true]);
      setStep(1);
      return;
    }
    if (password.length < min) {
      return;
    }
    setBusy(true);
    try {
      await signUp(name, email, password);
      onSent();
    } catch (e) {
      if (codeOf(e) === 'email_taken') {
        setTaken(true);
        setStep(1);
      } else {
        setError(authError(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('auth.createTitle')}
      </Text>
      <Text style={styles.p}>{t('auth.createSub')}</Text>
      <View style={styles.guide}>
        <HowItWorks
          guide={{
            key: 'signup',
            steps: [
              { glyph: '🙂', text: t('au.su.guide.1') },
              { glyph: '✉️', text: t('au.su.guide.2') },
              { glyph: '🔑', text: t('au.su.guide.3') },
            ],
          }}
        />
      </View>
      {config && !config.email_enabled ? (
        <InfoNote tone="warning" text={t('auth.emailOff')} />
      ) : null}
      {step === 0 ? (
        <>
          <StepHeader
            step={1}
            total={3}
            title={t('au.su.q.name')}
            subtitle={t('au.su.q.nameHint')}
          />
          <TextField
            label={t('auth.name')}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            placeholder={t('auth.namePh')}
            error={nameErr}
            onSubmitEditing={next}
            testID="signup-name"
          />
          <StepButtons onNext={next} nextTestID="signup-next" />
        </>
      ) : step === 1 ? (
        <>
          <StepHeader
            step={2}
            total={3}
            title={t('au.su.q.email')}
            subtitle={t('au.su.q.emailHint')}
          />
          <TextField
            label={t('auth.email')}
            value={email}
            onChangeText={v => {
              setTaken(false);
              setEmail(v);
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            placeholder="you@example.com"
            error={emailErr}
            onSubmitEditing={next}
            testID="signup-email"
          />
          {taken ? (
            <LinkText
              label={t('auth.signInInstead')}
              onPress={onSignIn}
              align="flex-start"
            />
          ) : null}
          <StepButtons
            onBack={() => setStep(0)}
            onNext={next}
            nextTestID="signup-next"
          />
        </>
      ) : (
        <>
          <StepHeader
            step={3}
            total={3}
            title={t('au.su.q.pw')}
            subtitle={t('au.su.q.pwHint', { n: min })}
          />
          <TextField
            label={t('auth.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!shown}
            autoCapitalize="none"
            error={pwErr}
            right={
              <ShowHide shown={shown} onToggle={() => setShown(v => !v)} />
            }
            onSubmitEditing={submit}
            testID="signup-password"
            style={styles.mb0}
          />
          <StrengthMeter password={password} />
          {error ? <InfoNote tone="warning" text={error} /> : null}
          <Text style={styles.consent}>{t('auth.consent')}</Text>
          <StepButtons
            onBack={() => setStep(1)}
            onNext={submit}
            nextLabel={t('au.su.create')}
            nextGlyph="✓"
            nextLoading={busy}
            nextTestID="signup-submit"
          />
        </>
      )}
      <WakingHint visible={slow} />
      <View style={styles.switchRow}>
        <Text style={styles.switchText}>{t('auth.haveAccount')}</Text>
        <LinkText
          label={t('login.title')}
          onPress={onSignIn}
          testID="to-signin"
        />
      </View>
    </>
  );
}

function ResendRow({
  email,
  purpose,
}: {
  email: string;
  purpose: 'verify_email' | 'reset_password';
}) {
  const styles = useStyles(makeStyles);
  const { resendCode } = useSession();
  const t = useT();
  const { left, restart } = useCountdown(RESEND_COOLDOWN_S);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{
    text: string;
    tone: 'gold' | 'warning';
  } | null>(null);
  const resend = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await resendCode(email, purpose);
      setMsg({ text: t('auth.codeSent'), tone: 'gold' });
      restart();
    } catch (e) {
      setMsg({ text: authError(e, t), tone: 'warning' });
      if (codeOf(e) === 'rate_limited') {
        restart();
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {msg ? <InfoNote tone={msg.tone} text={msg.text} /> : null}
      <View style={styles.resendRow}>
        <Text style={styles.switchText}>{t('auth.didntGet')}</Text>
        {left > 0 ? (
          <Text style={styles.countdown} testID="resend-countdown">
            {t('auth.resendIn', {
              time: `${Math.floor(left / 60)}:${String(left % 60).padStart(
                2,
                '0',
              )}`,
            })}
          </Text>
        ) : (
          <LinkText
            label={busy ? t('auth.sending') : t('auth.resend')}
            onPress={busy ? () => undefined : resend}
            testID="resend-code"
          />
        )}
      </View>
    </>
  );
}

function Verify({
  email,
  notice,
  onBack,
}: {
  email: string;
  notice: string | null;
  onBack: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { verifyEmail } = useSession();
  const t = useT();
  const [digits, setDigits] = useState(emptyCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slow = useSlowHint(busy);
  const inFlight = useRef(false);

  const submit = async (code: string) => {
    if (inFlight.current || code.length !== CODE_LENGTH) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await verifyEmail(email, code);
    } catch (e) {
      setError(authError(e, t));
      if (codeOf(e) === 'invalid_code') {
        setDigits(emptyCode());
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('auth.checkEmail')}
      </Text>
      <Text style={styles.p}>
        {t('auth.verifyBefore')}{' '}
        <Text style={styles.strong}>{email.trim().toLowerCase()}</Text>
        {t('auth.verifyAfter')}
      </Text>
      {notice ? <InfoNote tone="gold" text={notice} /> : null}
      <CodeInput
        value={digits}
        onChange={d => {
          setError(null);
          setDigits(d);
        }}
        onComplete={submit}
        error={!!error}
        disabled={busy}
      />
      {error ? <InfoNote tone="warning" text={error} /> : null}
      <BigActionButton
        glyph="✓"
        label={t('auth.verify')}
        onPress={() => submit(digits.join(''))}
        loading={busy}
        disabled={digits.join('').length !== CODE_LENGTH}
        testID="verify-submit"
      />
      <WakingHint visible={slow} />
      <ResendRow email={email} purpose="verify_email" />
      <LinkText label={t('auth.differentEmail')} onPress={onBack} />
    </>
  );
}

function Forgot({
  email,
  setEmail,
  onSent,
  onBack,
}: {
  email: string;
  setEmail: (v: string) => void;
  onSent: () => void;
  onBack: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { forgotPassword } = useSession();
  const t = useT();
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slow = useSlowHint(busy);
  const emailErr =
    submitted && !isValidEmail(email) ? t('auth.err.email') : null;

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (!isValidEmail(email)) {
      return;
    }
    setBusy(true);
    try {
      await forgotPassword(email);
      onSent();
    } catch (e) {
      setError(authError(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('auth.resetTitle')}
      </Text>
      <Text style={styles.p}>{t('auth.resetSub')}</Text>
      <TextField
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="you@example.com"
        error={emailErr}
        onSubmitEditing={submit}
        testID="forgot-email"
      />
      {error ? <InfoNote tone="warning" text={error} /> : null}
      <BigActionButton
        glyph="✉️"
        label={t('auth.sendReset')}
        onPress={submit}
        loading={busy}
        testID="forgot-submit"
      />
      <WakingHint visible={slow} />
      <LinkText label={t('auth.backToSignIn')} onPress={onBack} />
    </>
  );
}

function Reset({ email, onBack }: { email: string; onBack: () => void }) {
  const styles = useStyles(makeStyles);
  const { resetPassword } = useSession();
  const t = useT();
  const [digits, setDigits] = useState(emptyCode);
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slow = useSlowHint(busy);
  const code = digits.join('');
  const codeErr = submitted && code.length !== CODE_LENGTH;
  const pwErr =
    submitted && password.length < PASSWORD_MIN
      ? t('auth.err.pwMin', { n: PASSWORD_MIN })
      : null;

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (code.length !== CODE_LENGTH || password.length < PASSWORD_MIN) {
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email, code, password);
    } catch (e) {
      setError(authError(e, t));
      if (codeOf(e) === 'invalid_code') {
        setDigits(emptyCode());
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('auth.newPwTitle')}
      </Text>
      <Text style={styles.p}>
        {t('auth.resetBefore')}{' '}
        <Text style={styles.strong}>{email.trim().toLowerCase()}</Text>{' '}
        {t('auth.resetAfter')}
      </Text>
      <Text style={styles.fieldLabel}>{t('auth.resetCode')}</Text>
      <CodeInput
        value={digits}
        onChange={d => {
          setError(null);
          setDigits(d);
        }}
        error={codeErr || (!!error && code.length === 0)}
        disabled={busy}
      />
      <TextField
        label={t('auth.newPassword')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!shown}
        autoCapitalize="none"
        error={pwErr}
        right={<ShowHide shown={shown} onToggle={() => setShown(s => !s)} />}
        onSubmitEditing={submit}
        testID="reset-password"
        style={styles.mb0}
      />
      <StrengthMeter password={password} />
      {error ? <InfoNote tone="warning" text={error} /> : null}
      <BigActionButton
        glyph="✓"
        label={t('auth.saveSignIn')}
        onPress={submit}
        loading={busy}
        style={styles.mtL}
        testID="reset-submit"
      />
      <WakingHint visible={slow} />
      <ResendRow email={email} purpose="reset_password" />
      <LinkText label={t('auth.differentEmail')} onPress={onBack} />
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    h1: { ...type.title, color: c.text, marginBottom: spacing.sm },
    p: { ...type.body, color: c.textMuted, marginBottom: spacing.xl },
    strong: { color: c.text, fontWeight: '600' },
    fieldLabel: { ...type.label, color: c.textMuted },
    link: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    linkText: { ...type.small, color: c.gold, fontWeight: '600' },
    showHide: {
      minHeight: MIN_TOUCH,
      justifyContent: 'center',
      paddingLeft: spacing.md,
    },
    showHideText: { ...type.label, color: c.gold },
    waking: {
      ...type.small,
      color: c.goldLight,
      fontStyle: 'italic',
      textAlign: 'center',
      marginTop: spacing.md,
    },
    orRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginVertical: spacing.xl,
    },
    orLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: c.border,
    },
    orText: {
      ...type.label,
      color: c.textFaint,
      marginHorizontal: spacing.md,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.md,
    },
    resendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: MIN_TOUCH,
      marginTop: spacing.md,
    },
    switchText: { ...type.small, color: c.textMuted, marginRight: spacing.xs },
    countdown: {
      ...type.small,
      color: c.textFaint,
      fontVariant: ['tabular-nums'],
    },
    strength: { marginTop: spacing.sm, marginBottom: spacing.lg },
    strengthBars: { flexDirection: 'row' },
    strengthBar: {
      flex: 1,
      height: 3,
      borderRadius: 2,
      marginRight: spacing.xs,
    },
    strengthText: {
      ...type.caption,
      color: c.textMuted,
      marginTop: spacing.xs,
    },
    consent: {
      ...type.caption,
      color: c.textFaint,
      textAlign: 'center',
      marginVertical: spacing.lg,
    },
    demoCard: { marginTop: spacing.xxxl },
    guide: { marginTop: -spacing.md, marginBottom: spacing.lg },
    mtL: { marginTop: spacing.lg },
    mbL: { marginBottom: spacing.lg },
    mb0: { marginBottom: 0 },
  });
