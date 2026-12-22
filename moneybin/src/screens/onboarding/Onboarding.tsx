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
import { Chip, Icon, Monogram, PrimaryButton } from '../../components';
import { LANGUAGES } from '../../i18n';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { AuthFlow } from '../auth/AuthFlow';
import { BanksStep } from '../settings/BanksScreen';
import { TrackingWizard } from '../settings/TrackingWizard';
import { spacing, TOUCH, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';

/** Kept for the app shell: onboarding no longer asks "how do you want to start". */
export type StartAction = 'manual' | 'import' | 'sample';
type Step = 'welcome' | 'login' | 'tracking' | 'banks';

/** Welcome (logo, one line, language chips, Get started) → sign in → "Set up tracking" (one button) → "Banks you use" (skippable) → Home. */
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
            <Icon name="chevronLeft" size={18} color={colors.text} />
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
          {step === 'welcome' ? (
            <Welcome onNext={() => setStep('login')} />
          ) : null}
          {step === 'login' ? <AuthFlow /> : null}
          {step === 'tracking' ? (
            <>
              <Text style={styles.h1} accessibilityRole="header">
                {t('v4.tracking')}
              </Text>
              <TrackingWizard onDone={() => setStep('banks')} />
            </>
          ) : null}
          {step === 'banks' ? <BanksStep onDone={() => onFinish(null)} /> : null}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const styles = useStyles(makeStyles);
  const { prefs, update, t } = usePrefs();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.welcome}>
      <Monogram size={88} />
      <Text style={styles.brand} accessibilityRole="header">
        Money Bin
      </Text>
      <Text style={styles.tagline}>{t('brand.tagline')}</Text>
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
      <PrimaryButton
        label={t('welcome3.cta')}
        onPress={onNext}
        testID="welcome-begin"
        style={[styles.cta, { marginBottom: insets.bottom }]}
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
      paddingHorizontal: spacing.lg,
      minHeight: TOUCH,
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    backSpace: { minHeight: TOUCH },
    pressed: { opacity: 0.7 },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
    },
    welcome: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: spacing.xl,
    },
    brand: { ...type.title, fontSize: 30, lineHeight: 36, color: c.text, marginTop: spacing.xl },
    tagline: {
      ...type.body,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    langs: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      marginTop: spacing.lg,
    },
    cta: { marginTop: spacing.lg, alignSelf: 'stretch' },
    h1: { ...type.title, color: c.text, marginBottom: spacing.sm },
  });
