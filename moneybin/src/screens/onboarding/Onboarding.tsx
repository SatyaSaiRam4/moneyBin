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
import { BigActionButton, Card, Icon, InfoNote } from '../../components';
import { LANGUAGES } from '../../i18n';
import { notificationCapture } from '../../native/notificationCapture';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { AuthFlow } from '../auth/AuthFlow';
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
  const { t } = usePrefs();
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
            accessibilityLabel={t('common.back')}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            testID="onb-back"
          >
            <Icon name="chevronLeft" size={18} />
            <Text style={styles.backText}>{t('common.back')}</Text>
          </Pressable>
        ) : (
          <View style={styles.backSpace} />
        )}
        <Text
          style={styles.stepText}
          accessibilityLabel={t('onb.step', {
            n: idx + 1,
            total: ORDER.length,
          })}
        >
          {t('onb.step', { n: idx + 1, total: ORDER.length })}
        </Text>
      </View>
      <View style={styles.progress} importantForAccessibility="no-hide-descendants">
        {ORDER.map((s, i) => (
          <View
            key={s}
            style={[styles.pSeg, i <= idx && styles.pSegOn, i > 0 && styles.pGap]}
          />
        ))}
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
          {step === 'login' ? <AuthFlow /> : null}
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
      <View style={styles.points}>
        {[
          ['✍️', t('welcome.point1')],
          ['🤝', t('welcome.point2')],
          ['🔒', t('welcome.point3')],
        ].map(([g, s]) => (
          <View key={s} style={styles.point} accessible accessibilityLabel={s}>
            <Text style={styles.pointGlyph} allowFontScaling={false}>
              {g}
            </Text>
            <Text style={styles.pointText}>{s}</Text>
          </View>
        ))}
      </View>
      <View style={styles.flex} />
      <BigActionButton
        label={t('welcome.cta')}
        glyph="👉"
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
            accessibilityLabel={`${l.label}${
              sel ? `, ${t('onb.selected')}` : ''
            }`}
          >
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.text }]}>
                {l.native}
              </Text>
              <Text style={[type.body, { color: colors.textMuted }]}>
                {l.label}
              </Text>
            </View>
            <View style={[styles.radio, sel && { borderColor: colors.gold }]}>
              {sel ? <View style={styles.radioDot} /> : null}
            </View>
          </Card>
        );
      })}
      <BigActionButton
        label={t('simple.next')}
        glyph="👉"
        onPress={onNext}
        style={styles.mtXL}
        testID="language-continue"
      />
    </>
  );
}

function Privacy({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { t } = usePrefs();
  const { colors } = useTheme();
  const yes = [t('privacy.yes1'), t('privacy.yes2'), t('privacy.yes3')];
  const never = [
    t('privacy.never1'),
    t('privacy.never2'),
    t('privacy.never3'),
    t('privacy.never4'),
  ];
  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('privacy.title')}
      </Text>
      <Card style={styles.mbL}>
        <Text style={[type.bodyStrong, { color: colors.moneyIn }]}>
          ✓ {t('privacy.capture')}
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
        <Text style={[type.bodyStrong, { color: colors.moneyOut }]}>
          ✕ {t('privacy.neverCapture')}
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
      <Text style={[styles.p, styles.mtL]}>{t('privacy.yours')}</Text>
      <BigActionButton
        label={t('privacy.understand')}
        glyph="👍"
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
      <Text style={styles.p}>{t('notif.body')}</Text>
      <Card style={styles.mbL}>
        {[t('notif.point1'), t('notif.point2'), t('notif.point3')].map(s => (
          <Text
            key={s}
            style={[type.body, styles.bullet, { color: colors.text }]}
          >
            ✓ {s}
          </Text>
        ))}
      </Card>
      {!supported ? (
        <InfoNote text={t('notif.unsupported')} />
      ) : granted ? (
        <InfoNote tone="gold" text={`✓ ${t('notif.on')}`} />
      ) : null}
      {supported && !granted ? (
        <BigActionButton
          label={t('notif.allow')}
          hint={t('notif.allowHint')}
          glyph="🔔"
          onPress={() =>
            notificationCapture.openPermissionSettings().catch(() => undefined)
          }
          style={styles.mtL}
          testID="notif-allow"
        />
      ) : null}
      <BigActionButton
        label={granted ? t('simple.next') : t('notif.skip')}
        glyph={granted ? '👉' : '✍️'}
        variant={granted ? 'primary' : 'secondary'}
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
  const options: {
    key: StartAction;
    glyph: string;
    title: string;
    body: string;
  }[] = [
    {
      key: 'manual',
      glyph: '✍️',
      title: t('start.manual'),
      body: t('start.manualSub'),
    },
    {
      key: 'import',
      glyph: '📄',
      title: t('start.import'),
      body: t('start.importSub'),
    },
    {
      key: 'sample',
      glyph: '👀',
      title:
        session?.mode === 'demo' ? t('start.sampleDemo') : t('start.sample'),
      body:
        session?.mode === 'demo'
          ? t('start.sampleDemoSub')
          : t('start.sampleSub'),
    },
  ];
  return (
    <>
      <Text style={styles.h1} accessibilityRole="header">
        {t('start.title')}
      </Text>
      <Text style={styles.p}>{t('start.sub')}</Text>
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
          accessibilityLabel={`${o.title}. ${o.body}`}
        >
          <View style={styles.startRow}>
            <Text style={styles.startGlyph} allowFontScaling={false}>
              {o.glyph}
            </Text>
            <View style={styles.flex}>
              <Text style={[type.heading, { color: colors.text }]}>
                {o.title}
              </Text>
              <Text
                style={[
                  type.body,
                  { color: colors.textMuted, marginTop: spacing.xs },
                ]}
              >
                {o.body}
              </Text>
            </View>
            <Icon name="chevronRight" size={16} color={colors.gold} />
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
      paddingHorizontal: spacing.xl,
      minHeight: MIN_TOUCH,
    },
    backBtn: {
      flexDirection: 'row',
      minHeight: MIN_TOUCH - 8,
      paddingLeft: spacing.md,
      paddingRight: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backText: { ...type.bodyStrong, color: c.text, marginLeft: spacing.xs },
    backSpace: { minHeight: MIN_TOUCH - 8 },
    pressed: { opacity: 0.7 },
    stepText: { ...type.label, color: c.gold },
    progress: {
      flexDirection: 'row',
      paddingHorizontal: spacing.xl,
      marginTop: spacing.sm,
    },
    pSeg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.surface3 },
    pSegOn: { backgroundColor: c.gold },
    pGap: { marginLeft: 4 },
    points: { alignSelf: 'stretch', marginTop: spacing.xxl },
    point: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.sm,
    },
    pointGlyph: { fontSize: 28, lineHeight: 34, marginRight: spacing.md },
    pointText: { ...type.lead, color: c.text, flex: 1 },
    startGlyph: { fontSize: 32, lineHeight: 40, marginRight: spacing.lg },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xxl,
      paddingTop: spacing.lg,
    },
    welcome: { flex: 1, alignItems: 'center', paddingTop: spacing.xxl },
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
      ...type.lead,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.lg,
      maxWidth: 320,
    },
    h1: { ...type.title, color: c.text, marginBottom: spacing.sm },
    p: { ...type.lead, color: c.textMuted, marginBottom: spacing.xl },
    langCard: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    radio: {
      width: 30,
      height: 30,
      borderRadius: 15,
      borderWidth: 2,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: c.gold,
    },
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
