/**
 * The Maya card on a payment notification (QuickMayaActivity) respects the app lock: when the lock is on,
 * the card first asks for the fingerprint (or the phone's screen lock inside the same system prompt; or
 * the app PIN on phones without either) before it shows any payment name or amount.
 * It skips the check only while the app itself is open and unlocked (same "lock again after" rule).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { FingerprintMark, PinDots, PinPad, type PinKey } from '../../components';
import { translate, type Lang, type StringKey } from '../../i18n';
import { appLock } from '../../native/appLock';
import { quickPay } from '../../native/quickPay';
import { secureStore } from '../../native/secureStore';
import { QuickMaya } from '../../quickpay/QuickMaya';
import { unlockStillValid } from '../../state/lockState';
import { radii, spacing, type, ThemeProvider, useTheme } from '../../theme';

const PREFS_KEY = 'mt.prefs.v1';

export interface CardLockPrefs {
  appLock: boolean;
  lockBiometric: boolean;
  lockTimeoutMin: number;
  pinLength: number;
  language: Lang;
}

/** The saved lock settings (same store as PrefsContext). Unreadable → lock off, like the app. */
export async function readCardLockPrefs(): Promise<CardLockPrefs> {
  try {
    const p = JSON.parse((await secureStore.getItem(PREFS_KEY)) ?? '{}');
    return {
      appLock: p.appLock === true,
      lockBiometric: p.lockBiometric !== false,
      lockTimeoutMin: typeof p.lockTimeoutMin === 'number' ? p.lockTimeoutMin : 1,
      pinLength: typeof p.pinLength === 'number' ? p.pinLength : 4,
      language: p.language === 'te' || p.language === 'hi' ? p.language : 'en',
    };
  } catch {
    return {
      appLock: false,
      lockBiometric: true,
      lockTimeoutMin: 1,
      pinLength: 4,
      language: 'en',
    };
  }
}

/** Does the card have to ask "show it's you" first? */
export function cardNeedsUnlock(p: CardLockPrefs, now = Date.now()): boolean {
  return p.appLock && !unlockStillValid(p.lockTimeoutMin, now);
}

/** Registered as the `QuickMaya` root (index.js): the lock check, then the Maya card. */
export function LockedQuickMaya() {
  const scheme = useColorScheme();
  const [prefs, setPrefs] = useState<CardLockPrefs | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    readCardLockPrefs().then(p => {
      if (live) {
        setPrefs(p);
        setOpen(!cardNeedsUnlock(p));
      }
    });
    return () => {
      live = false;
    };
  }, []);

  if (open) {
    return <QuickMaya />;
  }
  return (
    <ThemeProvider name={scheme === 'dark' ? 'dark' : 'light'}>
      {prefs ? (
        <CardLockView prefs={prefs} onOpen={() => setOpen(true)} />
      ) : null}
    </ThemeProvider>
  );
}

function CardLockView({
  prefs,
  onOpen,
}: {
  prefs: CardLockPrefs;
  onOpen: () => void;
}) {
  const { colors } = useTheme();
  const t = useCallback(
    (k: StringKey, vars?: Record<string, string | number>) =>
      translate(prefs.language, k, vars),
    [prefs.language],
  );
  const [canPrompt, setCanPrompt] = useState<boolean | null>(null);
  const [hasPin, setHasPin] = useState(false);
  const [usePin, setUsePin] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const prompted = useRef(false);
  const pinLength = Math.min(6, Math.max(4, prefs.pinLength || 4));

  const prompt = useCallback(async () => {
    setError(null);
    const r = await appLock.authenticateResult(
      t('lk.card.prompt'),
      t('lock.promptSub'),
    );
    if (r === 'success') {
      onOpen();
      return;
    }
    if (r === 'lockout') {
      setError(t(hasPin ? 'lk.lockout' : 'lk.lockoutNoPin'));
      if (hasPin) {
        setUsePin(true);
      }
    } else if (r !== 'cancelled') {
      setError(t('lk.notDone'));
    }
  }, [hasPin, onOpen, t]);

  useEffect(() => {
    let live = true;
    Promise.all([
      appLock.getBiometricStatus(),
      appLock.hasPin().catch(() => false),
    ]).then(([b, p]) => {
      if (!live) {
        return;
      }
      setHasPin(p);
      const ok = prefs.lockBiometric && b.deviceAuth;
      setCanPrompt(ok);
      setUsePin(!ok && p);
    });
    return () => {
      live = false;
    };
  }, [prefs.lockBiometric]);

  useEffect(() => {
    if (canPrompt && !prompted.current) {
      prompted.current = true;
      prompt();
    }
  }, [canPrompt, prompt]);

  const onKey = async (k: PinKey) => {
    if (busy || k === 'bio') {
      if (k === 'bio') {
        prompt();
      }
      return;
    }
    if (k === 'del') {
      setPin(v => v.slice(0, -1));
      return;
    }
    setError(null);
    const next = (pin + k).slice(0, pinLength);
    setPin(next);
    if (next.length < pinLength) {
      return;
    }
    setBusy(true);
    try {
      const r = await appLock.verifyPin(next);
      setPin('');
      if (r.ok) {
        onOpen();
      } else {
        setError(
          r.lockedForMs > 0
            ? t('lock.tooMany', { s: Math.ceil(r.lockedForMs / 1000) })
            : t('lk.card.wrongPin'),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    quickPay.closeCard();
  };

  return (
    <View style={styles.root} testID="card-lock">
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
      />
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <View style={styles.center}>
          {usePin ? null : <FingerprintMark size={48} color={colors.accent} />}
          <Text
            style={[type.title, styles.text, { color: colors.text }]}
            accessibilityRole="header"
          >
            {t('lk.card.title')}
          </Text>
          <Text style={[type.body, styles.text, { color: colors.textMuted }]}>
            {t('lk.card.body')}
          </Text>
          {error ? (
            <Text
              style={[type.small, styles.text, { color: colors.moneyOut }]}
              accessibilityLiveRegion="polite"
            >
              {error}
            </Text>
          ) : null}
        </View>
        {usePin ? (
          <>
            <PinDots length={pinLength} filled={pin.length} error={!!error} />
            <PinPad
              onKey={onKey}
              showBiometric={!!canPrompt}
              biometricLabel={t('lock.useFingerprint')}
              deleteLabel={t('common.delete')}
              disabled={busy}
            />
          </>
        ) : null}
        <View style={styles.row}>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            style={[styles.btn, styles.ghost, { borderColor: colors.borderStrong }]}
            testID="card-lock-close"
          >
            <Text style={[type.bodyStrong, { color: colors.text }]}>
              {t('common.close')}
            </Text>
          </Pressable>
          {usePin ? null : (
            <Pressable
              onPress={prompt}
              disabled={canPrompt === false}
              accessibilityRole="button"
              style={[styles.btn, { backgroundColor: colors.accent }]}
              testID="card-lock-unlock"
            >
              <Text style={[type.bodyStrong, { color: colors.onAccent }]}>
                {t('lk.card.unlock')}
              </Text>
            </Pressable>
          )}
        </View>
        {!usePin && hasPin ? (
          <Pressable
            onPress={() => {
              setError(null);
              setUsePin(true);
            }}
            accessibilityRole="button"
            style={styles.link}
            testID="card-lock-use-pin"
          >
            <Text style={[type.body, { color: colors.accent }]}>
              {t('lk.usePin')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent', justifyContent: 'flex-end' },
  card: {
    borderTopLeftRadius: radii.xl + spacing.sm,
    borderTopRightRadius: radii.xl + spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.md,
  },
  center: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg },
  text: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: spacing.md },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { borderWidth: 1 },
  link: { alignSelf: 'center', paddingVertical: spacing.md, minHeight: 44 },
});
