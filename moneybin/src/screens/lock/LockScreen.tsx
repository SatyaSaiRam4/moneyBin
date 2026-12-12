import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Monogram, PinDots, PinPad, type PinKey } from '../../components';
import { appLock, type BiometricStatus } from '../../native/appLock';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useTheme } from '../../theme';

/** Full-screen lock: PIN pad with fingerprint / screen-lock fallback. */
export function LockScreen({
  onUnlock,
  onForgot,
}: {
  onUnlock: () => void;
  /** Called when the user cannot unlock (no biometrics, forgot PIN). */
  onForgot: () => void;
}) {
  const { prefs, t } = usePrefs();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [bio, setBio] = useState<BiometricStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;
  const prompted = useRef(false);

  const pinLength = Math.min(6, Math.max(4, prefs.pinLength || 4));
  const bioOn = prefs.lockBiometric && !!bio?.deviceAuth;

  const tryBiometric = useCallback(async () => {
    try {
      const ok = await appLock.authenticate(
        t('lock.promptTitle'),
        t('lock.promptSub'),
      );
      if (ok) {
        onUnlock();
      }
    } catch {
      setError(t('lock.bioFailed'));
    }
  }, [onUnlock, t]);

  useEffect(() => {
    appLock.getBiometricStatus().then(setBio);
  }, []);

  useEffect(() => {
    if (bioOn && !prompted.current) {
      prompted.current = true;
      tryBiometric();
    }
  }, [bioOn, tryBiometric]);

  useEffect(() => {
    if (lockedUntil <= Date.now()) {
      return;
    }
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const waitSec = Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  const doShake = () => {
    shake.setValue(0);
    Animated.sequence(
      [10, -10, 6, -6, 0].map(v =>
        Animated.timing(shake, {
          toValue: v,
          duration: 50,
          useNativeDriver: true,
        }),
      ),
    ).start();
  };

  const check = async (candidate: string) => {
    setChecking(true);
    try {
      const r = await appLock.verifyPin(candidate);
      if (r.ok) {
        setError(null);
        onUnlock();
        return;
      }
      doShake();
      setPin('');
      if (r.lockedForMs > 0) {
        setLockedUntil(Date.now() + r.lockedForMs);
        setNow(Date.now());
        setError(null);
      } else {
        setError(t('lock.wrongPin'));
      }
    } finally {
      setChecking(false);
    }
  };

  const onKey = (k: PinKey) => {
    if (k === 'bio') {
      tryBiometric();
      return;
    }
    if (waitSec > 0 || checking) {
      return;
    }
    if (k === 'del') {
      setPin(p => p.slice(0, -1));
      return;
    }
    setError(null);
    const next = (pin + k).slice(0, pinLength);
    setPin(next);
    if (next.length === pinLength) {
      check(next);
    }
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.bg,
          paddingTop: insets.top + spacing.xxxl,
          paddingBottom: insets.bottom + spacing.lg,
        },
      ]}
      accessibilityViewIsModal
      testID="lock-screen"
    >
      <View style={styles.top}>
        <Monogram size={84} />
        <Text
          style={[type.title, styles.title, { color: colors.text }]}
          accessibilityRole="header"
        >
          {t('lock.title')}
        </Text>
        <Text style={[type.small, { color: colors.textMuted }]}>
          {t('lock.enterPin')}
        </Text>
        <Animated.View style={{ transform: [{ translateX: shake }] }}>
          <PinDots length={pinLength} filled={pin.length} error={!!error} />
        </Animated.View>
        <Text
          style={[
            type.small,
            styles.msg,
            { color: waitSec > 0 || error ? colors.moneyOut : colors.bg },
          ]}
          accessibilityLiveRegion="polite"
        >
          {waitSec > 0 ? t('lock.tooMany', { s: waitSec }) : error ?? ' '}
        </Text>
      </View>
      <View style={styles.bottom}>
        <PinPad
          onKey={onKey}
          showBiometric={bioOn}
          biometricLabel={t('lock.useFingerprint')}
          deleteLabel={t('common.delete')}
          disabled={checking}
        />
        <View style={styles.links}>
          {bioOn ? (
            <Pressable
              onPress={tryBiometric}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.link}
            >
              <Text style={[type.bodyStrong, { color: colors.gold }]}>
                {t('lock.useFingerprint')}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onForgot}
            accessibilityRole="button"
            accessibilityLabel={t('lock.forgot')}
            hitSlop={8}
            style={styles.link}
            testID="lock-forgot"
          >
            <Text style={[type.body, { color: colors.textMuted }]}>
              {t('lock.forgot')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.xxl,
    justifyContent: 'space-between',
  },
  top: { alignItems: 'center' },
  title: { marginTop: spacing.xl, marginBottom: spacing.xs },
  msg: { minHeight: 18, textAlign: 'center' },
  bottom: { alignItems: 'center' },
  links: { alignItems: 'center', marginTop: spacing.sm },
  link: {
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
});
