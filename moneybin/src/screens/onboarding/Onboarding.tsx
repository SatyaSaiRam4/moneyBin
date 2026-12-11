import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Button,
  Card,
  Icon,
  InfoNote,
  SegmentedControl,
  TextField,
} from '../../components';
import { isSupabaseConfigured } from '../../config';
import { LANGUAGES } from '../../i18n';
import { notificationCapture } from '../../native/notificationCapture';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import {
  MIN_TOUCH,
  radii,
  spacing,
  type,
  useStyles,
  useTheme,
} from '../../theme';
import type { Palette } from '../../theme';

export type StartAction = 'manual' | 'import' | 'sample';
type Step =
  | 'welcome'
  | 'language'
  | 'login'
  | 'privacy'
  | 'notification'
  | 'start';
const ORDER: Step[] = [
  'welcome',
  'language',
  'login',
  'privacy',
  'notification',
  'start',
];

export function Onboarding({
  initialStep,
  onFinish,
}: {
  initialStep: Step;
  onFinish: (action: StartAction | null) => void;
}) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const [step, setStep] = useState<Step>(initialStep);
  const anim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 320,
      useNativeDriver: true,
    }).start();
  }, [step, anim]);

  // Once signed in (or in demo), move past the login step.
  useEffect(() => {
    if (session && step === 'login') {
      setStep('privacy');
    }
  }, [session, step]);

  const go = (s: Step) => setStep(s);
  const idx = ORDER.indexOf(step);
  const back =
    idx > 0 && step !== 'privacy' ? () => setStep(ORDER[idx - 1]) : undefined;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        {back ? (
          <Pressable
            onPress={back}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backBtn}
          >
            <Icon name="chevronLeft" size={18} />
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
        <View
          style={styles.progress}
          accessibilityLabel={`Step ${idx + 1} of ${ORDER.length}`}
        >
          {ORDER.map((s, i) => (
            <View key={s} style={[styles.pDot, i <= idx && styles.pDotOn]} />
          ))}
        </View>
        <View style={styles.backBtn} />
      </View>
      <Animated.View
        style={[
          styles.flex,
          {
            opacity: anim,
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [14, 0],
                }),
              },
            ],
          },
        ]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + spacing.xxl },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'welcome' ? (
            <Welcome onNext={() => go('language')} />
          ) : null}
          {step === 'language' ? (
            <Language onNext={() => go(session ? 'privacy' : 'login')} />
          ) : null}
          {step === 'login' ? <Login /> : null}
          {step === 'privacy' ? (
            <Privacy onNext={() => go('notification')} />
          ) : null}
          {step === 'notification' ? (
            <Notification onNext={() => go('start')} />
          ) : null}
          {step === 'start' ? <Start onPick={onFinish} /> : null}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <View style={styles.welcome}>
      <View style={styles.monogram}>
        <Text style={[styles.monoText, { color: colors.gold }]}>M</Text>
      </View>
      <Text style={styles.brand} accessibilityRole="header">
        MoneyTrack
      </Text>
      <View style={[styles.rule, { backgroundColor: colors.gold }]} />
      <Text style={styles.tagline}>{t('brand.tagline')}</Text>
      <Text style={styles.sub}>{t('welcome.sub')}</Text>
      <View style={styles.flex} />
      <Button
        label={t('welcome.cta')}
        onPress={onNext}
        testID="welcome-begin"
        style={styles.mtXL}
      />
    </View>
  );
}

function Language({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { prefs, update, t } = usePrefs();
  const { colors } = useTheme();
  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('language.title')}
      </Text>
      <Text style={styles.p}>{t('language.sub')}</Text>
      {LANGUAGES.map(l => {
        const sel = prefs.language === l.code;
        return (
          <Card
            key={l.code}
            variant={sel ? 'gold' : 'default'}
            style={styles.langCard}
            onPress={() => update({ language: l.code })}
            accessibilityLabel={`${l.label}${sel ? ', selected' : ''}`}
          >
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.text }]}>
                {l.native}
              </Text>
              <Text style={[type.small, { color: colors.textMuted }]}>
                {l.label}
              </Text>
            </View>
            <View style={[styles.radio, sel && { borderColor: colors.gold }]}>
              {sel ? <View style={styles.radioDot} /> : null}
            </View>
          </Card>
        );
      })}
      <Button
        label={t('common.continue')}
        onPress={onNext}
        style={styles.mtXL}
        testID="language-continue"
      />
    </>
  );
}

function Login() {
  const styles = useStyles(makeStyles);
  const { signIn, signUp, startDemo } = useSession();
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const configured = isSupabaseConfigured();
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());

  const submit = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'in') {
        await signIn(email, password);
      } else {
        const ok = await signUp(email, password);
        if (!ok) {
          setInfo('Check your email to confirm your account, then sign in.');
          setMode('in');
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {mode === 'in' ? t('login.title') : t('login.signup')}
      </Text>
      <Card variant="gold" style={styles.demoCard}>
        <Text style={[type.heading, { color: colors.text }]}>
          See it with sample money
        </Text>
        <Text
          style={[
            type.small,
            { color: colors.textMuted, marginTop: spacing.xs },
          ]}
        >
          {t('login.demoSub')}
        </Text>
        <Button
          label={t('login.demo')}
          onPress={startDemo}
          style={styles.mtL}
          testID="explore-demo"
        />
      </Card>
      <View style={styles.orRow}>
        <View style={[styles.orLine, { backgroundColor: colors.border }]} />
        <Text
          style={[
            type.label,
            { color: colors.textFaint, marginHorizontal: spacing.md },
          ]}
        >
          or use your account
        </Text>
        <View style={[styles.orLine, { backgroundColor: colors.border }]} />
      </View>
      {!configured ? (
        <InfoNote
          tone="warning"
          text="Sign-in isn't configured in this build yet (Supabase URL and key are empty in src/config.ts). Demo mode works fully."
        />
      ) : null}
      <SegmentedControl
        options={[
          { value: 'in', label: t('login.title') },
          { value: 'up', label: t('login.signup') },
        ]}
        value={mode}
        onChange={setMode}
      />
      <View style={styles.mtL} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="you@example.com"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        placeholder={mode === 'up' ? 'At least 8 characters' : ''}
        error={
          mode === 'up' && password && password.length < 8
            ? 'Use at least 8 characters'
            : null
        }
        onSubmitEditing={submit}
      />
      {error ? <InfoNote tone="warning" text={error} /> : null}
      {info ? <InfoNote tone="gold" text={info} /> : null}
      <Button
        label={mode === 'in' ? t('login.title') : t('login.signup')}
        variant="outline"
        onPress={submit}
        loading={busy}
        disabled={
          !configured || !emailOk || password.length < (mode === 'up' ? 8 : 1)
        }
      />
    </>
  );
}

function Privacy({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { colors } = useTheme();
  const yes = [
    'Payment alerts from PhonePe, Google Pay, Paytm and your bank apps',
    'Amount, money in or out, payee name or UPI ID, reference and time',
    'What you add yourself: people, purposes, notes',
  ];
  const never = [
    'OTPs and verification codes',
    'UPI PINs, card PINs or CVVs',
    'Passwords',
    'Personal chats or other notifications',
  ];
  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('privacy.title')}
      </Text>
      <Card style={styles.mbL}>
        <Text style={[type.label, { color: colors.moneyIn }]}>
          ✓ What we capture
        </Text>
        {yes.map(s => (
          <Text
            key={s}
            style={[type.body, styles.bullet, { color: colors.text }]}
          >
            • {s}
          </Text>
        ))}
      </Card>
      <Card variant="gold">
        <Text style={[type.label, { color: colors.moneyOut }]}>
          ✕ What we never capture
        </Text>
        {never.map(s => (
          <Text
            key={s}
            style={[type.body, styles.bullet, { color: colors.text }]}
          >
            • {s}
          </Text>
        ))}
      </Card>
      <Text style={[styles.p, styles.mtL]}>
        Your data is yours: export it any time, and delete your account from
        Settings. UPI IDs are masked in exports.
      </Text>
      <Button
        label="I understand"
        onPress={onNext}
        style={styles.mtL}
        testID="privacy-continue"
      />
    </>
  );
}

function Notification({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { api } = useSession();
  const { colors } = useTheme();
  const supported = notificationCapture.isSupported();
  const [granted, setGranted] = useState(false);

  useEffect(() => {
    if (!supported) {
      return;
    }
    const check = () =>
      notificationCapture
        .hasPermission()
        .then(ok => {
          setGranted(ok);
          if (ok) {
            api
              ?.setConsent({
                scope: 'notification_capture',
                granted: true,
                version: '1',
              })
              .catch(() => undefined);
          }
        })
        .catch(() => undefined);
    check();
    const sub = AppState.addEventListener(
      'change',
      s => s === 'active' && check(),
    );
    return () => sub.remove();
  }, [supported, api]);

  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('notif.title')}
      </Text>
      <Text style={styles.p}>
        Allow notification access and payment alerts from supported apps are
        recorded as they arrive — you add the who and why. Some alerts can be
        missed, so you can always add or import payments too.
      </Text>
      <Card style={styles.mbL}>
        {[
          'Works with PhonePe, GPay, Paytm & bank apps',
          'Runs on your phone; uploads only payment details',
          'Turn it off any time in Settings',
        ].map(s => (
          <Text
            key={s}
            style={[type.body, styles.bullet, { color: colors.text }]}
          >
            ✓ {s}
          </Text>
        ))}
      </Card>
      {!supported ? (
        <InfoNote text="Automatic capture isn't available on this device. You can add payments manually or import CSV statements." />
      ) : granted ? (
        <InfoNote tone="gold" text="✓ Notification access is on." />
      ) : null}
      {supported && !granted ? (
        <Button
          label="Allow notification access"
          onPress={() =>
            notificationCapture.openPermissionSettings().catch(() => undefined)
          }
          style={styles.mtL}
        />
      ) : null}
      <Button
        label={granted ? t('common.continue') : t('notif.skip')}
        variant={granted ? 'primary' : 'ghost'}
        onPress={onNext}
        style={styles.mtSm}
        testID="notif-continue"
      />
    </>
  );
}

function Start({ onPick }: { onPick: (a: StartAction | null) => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { session, startDemo } = useSession();
  const { colors } = useTheme();
  const options: { key: StartAction; title: string; body: string }[] = [
    {
      key: 'manual',
      title: 'Add a payment now',
      body: 'Start with one payment — who, how much, and why.',
    },
    {
      key: 'import',
      title: 'Import a bank CSV',
      body: 'Bring in past months from your bank statement.',
    },
    {
      key: 'sample',
      title:
        session?.mode === 'demo'
          ? 'Explore the sample data'
          : 'Look around with sample data',
      body:
        session?.mode === 'demo'
          ? 'Two months of realistic payments are ready.'
          : 'Switches to demo mode; sign in again later.',
    },
  ];
  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('start.title')}
      </Text>
      {options.map(o => (
        <Card
          key={o.key}
          style={styles.mbL}
          variant={
            o.key === 'sample' && session?.mode === 'demo' ? 'gold' : 'default'
          }
          onPress={() => {
            if (o.key === 'sample' && session?.mode !== 'demo') {
              startDemo();
            }
            onPick(o.key);
          }}
          accessibilityLabel={o.title}
        >
          <View style={styles.startRow}>
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.text }]}>
                {o.title}
              </Text>
              <Text
                style={[
                  type.small,
                  { color: colors.textMuted, marginTop: spacing.xs },
                ]}
              >
                {o.body}
              </Text>
            </View>
            <Icon name="chevronRight" size={14} color={colors.gold} />
          </View>
        </Card>
      ))}
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
    },
    backBtn: {
      width: MIN_TOUCH,
      height: MIN_TOUCH,
      alignItems: 'center',
      justifyContent: 'center',
    },
    progress: { flexDirection: 'row' },
    pDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: c.surface3,
      marginHorizontal: 3,
    },
    pDotOn: { backgroundColor: c.gold },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xxl,
      paddingTop: spacing.lg,
    },
    welcome: { flex: 1, alignItems: 'center', paddingTop: spacing.huge },
    monogram: {
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 1,
      borderColor: c.hairlineGold,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xxl,
    },
    monoText: { fontFamily: type.serif, fontSize: 48 },
    brand: {
      fontFamily: type.serif,
      fontSize: 40,
      color: c.text,
      letterSpacing: 1,
    },
    rule: { width: 40, height: 1, marginVertical: spacing.xl },
    tagline: {
      fontFamily: type.serif,
      fontSize: 20,
      lineHeight: 28,
      color: c.goldLight,
      textAlign: 'center',
      fontStyle: 'italic',
    },
    sub: {
      ...type.body,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.lg,
      maxWidth: 320,
    },
    h1: { ...type.title, color: c.text, marginBottom: spacing.sm },
    p: { ...type.body, color: c.textMuted, marginBottom: spacing.xl },
    langCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: c.gold,
    },
    demoCard: { marginTop: spacing.lg },
    orRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginVertical: spacing.xl,
    },
    orLine: { flex: 1, height: StyleSheet.hairlineWidth },
    bullet: { marginTop: spacing.sm },
    mbL: { marginBottom: spacing.lg },
    mtL: { marginTop: spacing.lg },
    mtSm: { marginTop: spacing.sm },
    mtXL: { marginTop: spacing.xxxl, alignSelf: 'stretch' },
    startRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radii.md,
    },
  });
