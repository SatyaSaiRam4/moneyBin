import React, { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Row, SwitchRow, type IconName } from '../../components';
import { appLock, type BiometricStatus } from '../../native/appLock';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';

/** What the fingerprint row shows for a phone: nothing, "set it up in phone settings", or the switch. */
export function fingerprintRowKind(
  bio: BiometricStatus | null,
): 'none' | 'setup' | 'switch' {
  if (!bio) {
    return 'none';
  }
  if (bio.biometric === 'available') {
    return 'switch';
  }
  return bio.biometric === 'none_enrolled' ? 'setup' : 'none';
}

/** Phone biometric status, refreshed when the user comes back from the phone's settings. */
export function useBiometricStatus(): BiometricStatus | null {
  const [bio, setBio] = useState<BiometricStatus | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      appLock.getBiometricStatus().then(b => {
        if (live) {
          setBio(b);
        }
      });
    load();
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        load();
      }
    });
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return bio;
}

/**
 * "Fingerprint unlock" (Settings → Privacy & security, and the Lock page).
 * - Only on phones with a fingerprint/face sensor. No finger saved yet → a row that opens the phone's
 *   "add a fingerprint" screen.
 * - Turning it ON needs one good scan. If the app lock was off, this turns it on as a fingerprint lock;
 *   the phone's own screen lock is the fallback until the user also makes an app PIN.
 * - Turning it OFF also asks for the finger (or screen lock). With no app PIN, the lock turns off with it.
 */
export function FingerprintSetting({
  glyph,
  divider,
  onChanged,
}: {
  glyph?: IconName;
  divider?: boolean;
  /** After a change (the Lock page reloads "has a PIN"). */
  onChanged?: () => void;
}) {
  const { prefs, update, t } = usePrefs();
  const { show } = useToast();
  const bio = useBiometricStatus();
  const [busy, setBusy] = useState(false);
  const kind = fingerprintRowKind(bio);
  const on = prefs.appLock && prefs.lockBiometric;

  const toggle = useCallback(
    async (v: boolean) => {
      if (busy) {
        return;
      }
      setBusy(true);
      try {
        const r = await appLock.authenticateResult(
          v ? t('lk.fpCheckTitle') : t('lock.promptTitle'),
          v ? t('lk.fpCheckSub') : t('lk.fpOffSub'),
        );
        if (r !== 'success') {
          if (r === 'lockout') {
            show({ message: t('lk.fpBusy'), tone: 'error' });
          } else if (v) {
            show({ message: t('lk.fpNotOn') });
          }
          return;
        }
        if (v) {
          update({ appLock: true, lockBiometric: true });
          show({ message: t('lk.fpOn') });
        } else {
          const pin = await appLock.hasPin().catch(() => false);
          update(
            pin ? { lockBiometric: false } : { appLock: false, lockBiometric: false },
          );
          show({ message: t(pin ? 'lk.fpOff' : 'security.lockOff') });
        }
        onChanged?.();
      } finally {
        setBusy(false);
      }
    },
    [busy, onChanged, show, t, update],
  );

  if (kind === 'none') {
    return null;
  }
  if (kind === 'setup') {
    return (
      <Row
        glyph={glyph}
        tone={glyph ? 'teal' : undefined}
        title={t('lk.fpSetup')}
        chevron
        divider={divider}
        onPress={() => {
          appLock.openBiometricEnroll();
        }}
        testID="fp-setup"
      />
    );
  }
  return (
    <SwitchRow
      glyph={glyph}
      title={t('lk.fp')}
      value={on}
      disabled={busy}
      divider={divider}
      onValueChange={toggle}
      testID="fp-switch"
    />
  );
}
(FingerprintSetting as unknown as { isPremiumRow: boolean }).isPremiumRow = true;
