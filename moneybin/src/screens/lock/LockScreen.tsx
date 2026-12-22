import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FingerprintMark,
  Monogram,
  PinDots,
  PinPad,
  type PinKey,
} from '../../components';
import { appLock, type BiometricStatus } from '../../native/appLock';
import { usePrefs } from '../../state/PrefsContext';
import { radii, spacing, type, useTheme } from '../../theme';

/**
 * Full-screen lock. With fingerprint unlock on, it opens on a big fingerprint button and shows the
 * system prompt at once (the phone's screen lock works inside that prompt too); "Use PIN" switches to the
 * PIN pad. Cancel → PIN pad; too many fingerprint tries (lockout) → PIN pad with a plain message.
 * Without a PIN (fingerprint-only lock) it stays on the fingerprint button.
 */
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

  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [mode, setMode] = useState<'bio' | 'pin' | null>(null);

  const pinLength = Math.min(6, Math.max(4, prefs.pinLength || 4));
  const bioOn = prefs.lockBiometric && !!bio?.deviceAuth;

  const tryBiometric = useCallback(async () => {
    const r = await appLock.authenticateResult(
      t('lock.promptTitle'),
      t('lock.promptSub'),
    );
    if (r === 'success') {
      setError(null);
      onUnlock();
      return;
    }
    if (hasPin) {
      // cancel, lockout or a sensor problem: the PIN is the way in
      setMode('pin');
      setError(
        r === 'lockout'
          ? t('lk.lockout')
          : r === 'cancelled'
          ? null
          : t('lock.bioFailed'),
      );
      return;
    }
    setError(r === 'lockout' ? t('lk.lockoutNoPin') : t('lk.notDone'));
  }, [hasPin, onUnlock, t]);

  useEffect(() => {
    let live = true;
    Promise.all([
      appLock.getBiometricStatus(),
      appLock.hasPin().catch(() => false),
    ]).then(([b, p]) => {
      if (!live) {
        return;
      }
      setBio(b);
      setHasPin(p);
      const canBio = prefs.lockBiometric && b.deviceAuth;
      setMode(canBio && (b.biometric === 'available' || !p) ? 'bio' : 'pin');
    });
    return () => {
      live = false;
    };
    // decided once per showing of the lock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode !== null && bioOn && !prompted.current) {
      prompted.current = true;
      tryBiometric();
    }
  }, [mode, bioOn, tryBiometric]);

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

  const rootStyle = [
    styles.root,
    {
      backgroundColor: colors.bg,
      paddingTop: insets.top + spacing.xxxl,
      paddingBottom: insets.bottom + spacing.lg,
    },
  ];
  const message = (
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
  );
  const forgotLink = (
    <Pressable
      onPress={onForgot}
      accessibilityRole="button"
      accessibilityLabel={hasPin === false ? t('lk.cantOpen') : t('lock.forgot')}
      hitSlop={8}
      style={styles.link}
      testID="lock-forgot"
    >
      <Text style={[type.body, { color: colors.textMuted }]}>
        {hasPin === false ? t('lk.cantOpen') : t('lock.forgot')}
      </Text>
    </Pressable>
  );

  if (mode === 'bio') {
    return (
      <View style={rootStyle} accessibilityViewIsModal testID="lock-screen">
        <View style={styles.top}>
          <Monogram size={84} />
          <Text
            style={[type.title, styles.title, { color: colors.text }]}
            accessibilityRole="header"
          >
            {t('lock.title')}
          </Text>
          <Text style={[type.body, styles.sub, { color: colors.textMuted }]}>
            {t('lk.touch')}
          </Text>
        </View>
        <View style={styles.bioMid}>
          <Pressable
            onPress={tryBiometric}
            accessibilityRole="button"
            accessibilityLabel={t('lk.touchA11y')}
            testID="lock-fingerprint"
            style={({ pressed }) => [
              styles.bioBtn,
              {
                backgroundColor: pressed ? colors.accentSoft : colors.surface,
                borderColor: colors.accentLine,
              },
            ]}
          >
            <FingerprintMark size={64} color={colors.accent} />
          </Pressable>
          {message}
        </View>
        <View style={styles.links}>
          {hasPin ? (
            <Pressable
              onPress={() => {
                setError(null);
                setMode('pin');
              }}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.link}
              testID="lock-use-pin"
            >
              <Text style={[type.bodyStrong, { color: colors.accent }]}>
                {t('lk.usePin')}
              </Text>
            </Pressable>
          ) : null}
          {forgotLink}
        </View>
      </View>
    );
  }

  return (
    <View style={rootStyle} accessibilityViewIsModal testID="lock-screen">
      <View style={styles.top}>
        <Monogram size={84} />
        <Text
          style={[type.title, styles.title, { color: colors.text }]}
          accessibilityRole="header"
        >
          {t('lock.title')}
        </Text>
        {mode === 'pin' ? (
          <>
            <Animated.View style={{ transform: [{ translateX: shake }] }}>
              <PinDots length={pinLength} filled={pin.length} error={!!error} />
            </Animated.View>
            {message}
          </>
        ) : null}
      </View>
      {mode === 'pin' ? (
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
                testID="lock-use-fingerprint"
              >
                <Text style={[type.bodyStrong, { color: colors.accent }]}>
                  {t('lock.useFingerprint')}
                </Text>
              </Pressable>
            ) : null}
            {forgotLink}
          </View>
        </View>
      ) : null}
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
  sub: { textAlign: 'center' },
  bioMid: { alignItems: 'center' },
  bioBtn: {
    width: 128,
    height: 128,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  msg: { minHeight: 18, textAlign: 'center' },
  bottom: { alignItems: 'center' },
  links: { alignItems: 'center', marginTop: spacing.sm },
  link: {
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
});
