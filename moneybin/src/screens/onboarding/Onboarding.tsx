import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigActionButton, Chip, Icon, Monogram } from '../../components';
import { LANGUAGES } from '../../i18n';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { AuthFlow } from '../auth/AuthFlow';
import { TrackingWizard } from '../settings/TrackingWizard';
import { MIN_TOUCH, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';

/** Kept for the app shell: onboarding no longer asks "how do you want to start". */
export type StartAction = 'manual' | 'import' | 'sample';
type Step = 'welcome' | 'login' | 'tracking';

/** Welcome (3 short points) → sign in → "Set up tracking" (one button) → Home. */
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
  const { colors } = useTheme();
  const [step, setStep] = useState<Step>(initialStep);
  const anim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 240,
      useNativeDriver: true,
    }).start();
  }, [step, anim]);

  // Signed in → set up tracking. Sample data has nothing to track: straight to Home.
  useEffect(() => {
    if (session && step === 'login') {
      if (session.mode === 'demo') {
        onFinish(null);
      } else {
        setStep('tracking');
      }
    }
  }, [session, step, onFinish]);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
        {step === 'login' ? (
          <Pressable
            onPress={() => setStep('welcome')}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            testID="onb-back"
          >
            <Icon name="chevronLeft" size={18} color={colors.accent} />
            <Text style={styles.backText}>{t('common.back')}</Text>
          </Pressable>
        ) : (
          <View style={styles.backSpace} />
        )}
      </View>
      <Animated.View style={[styles.flex, { opacity: anim }]}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + spacing.xxl },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {step === 'welcome' ? <Welcome onNext={() => setStep('login')} /> : null}
          {step === 'login' ? <AuthFlow /> : null}
          {step === 'tracking' ? (
            <>
              <Text style={styles.h1} accessibilityRole="header">
                {t('setup.title')}
              </Text>
              <Text style={styles.p}>{t('setup.sub')}</Text>
              <TrackingWizard
                onDone={() => onFinish(null)}
                onLater={() => onFinish(null)}
              />
            </>
          ) : null}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { prefs, update, t } = usePrefs();
  const points = [
    ['✍️', t('welcome3.p1')],
    ['🤝', t('welcome3.p2')],
    ['🔒', t('welcome3.p3')],
  ];
  return (
    <View style={styles.welcome}>
      <Monogram size={88} />
      <Text style={styles.brand} accessibilityRole="header">
        MoneyTrack
      </Text>
      <Text style={styles.tagline}>{t('brand.tagline')}</Text>
      <View style={styles.points}>
        {points.map(([g, s]) => (
          <View key={s} style={styles.point} accessible accessibilityLabel={s}>
            <Text style={styles.pointGlyph} allowFontScaling={false}>
              {g}
            </Text>
            <Text style={styles.pointText}>{s}</Text>
          </View>
        ))}
      </View>
      <View style={styles.langs}>
        {LANGUAGES.map(l => (
          <Chip
            key={l.code}
            label={l.native}
            selected={prefs.language === l.code}
            onPress={() => update({ language: l.code })}
          />
        ))}
      </View>
      <BigActionButton
        label={t('welcome3.cta')}
        glyph="👉"
        onPress={onNext}
        testID="welcome-begin"
        style={styles.cta}
      />
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    flex: { flex: 1 },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      minHeight: MIN_TOUCH,
    },
    backBtn: {
      flexDirection: 'row',
      minHeight: MIN_TOUCH - 8,
      paddingRight: spacing.lg,
      alignItems: 'center',
    },
    backText: { ...type.bodyStrong, color: c.accent, marginLeft: spacing.xs },
    backSpace: { minHeight: MIN_TOUCH - 8 },
    pressed: { opacity: 0.7 },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xxl,
      paddingTop: spacing.lg,
    },
    welcome: { flex: 1, alignItems: 'center', paddingTop: spacing.xl },
    brand: { ...type.display, color: c.text, marginTop: spacing.xl },
    tagline: {
      ...type.lead,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    points: { alignSelf: 'stretch', marginTop: spacing.xxl },
    point: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.sm,
    },
    pointGlyph: { fontSize: 28, lineHeight: 34, marginRight: spacing.md },
    pointText: { ...type.lead, color: c.text, flex: 1 },
    langs: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      marginTop: spacing.xl,
    },
    cta: { marginTop: spacing.xl, alignSelf: 'stretch' },
    h1: { ...type.title, color: c.text, marginBottom: spacing.sm },
    p: { ...type.body, color: c.textMuted, marginBottom: spacing.lg },
  });
