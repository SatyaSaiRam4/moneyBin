import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BigActionButton, InfoNote, Sheet, TextField } from '../../components';
import { appLock } from '../../native/appLock';
import { googleSignIn, GoogleSignInError } from '../../native/googleSignIn';
import { setReauthHandler } from '../../services/reauthBridge';
import type { CodeSent } from '../../state/auth';
import { usePrefs } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { spacing, type, useTheme } from '../../theme';
import { authError } from '../auth/AuthFlow';
import { CodeInput, CODE_LENGTH, emptyCode } from '../auth/CodeInput';

type Step = 'choose' | 'password' | 'code';

/**
 * "Confirm it's you" (Phase 1B recent auth). Opens by itself when the server asks for a fresh check
 * before a sensitive action (remove a sign-in way or a phone, move payment reading, delete account,
 * full export). If the app lock with fingerprint is on, that is asked first (on this phone only);
 * then the server check: password, a code by email / SMS, or Google.
 */
export function ConfirmItsYouSheet() {
  const { user, auth, confirmIdentity } = useSession();
  const { prefs, t } = usePrefs();
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<Step>('choose');
  const [password, setPassword] = useState('');
  const [digits, setDigits] = useState(emptyCode);
  const [sent, setSent] = useState<CodeSent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleId, setGoogleId] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const finish = useCallback((ok: boolean) => {
    setVisible(false);
    const r = resolver.current;
    resolver.current = null;
    r?.(ok);
  }, []);

  const open = useCallback(async (): Promise<boolean> => {
    // Optional local gate: the phone's fingerprint / screen lock when the app lock uses it.
    if (prefs.appLock && prefs.lockBiometric) {
      try {
        const status = await appLock.getBiometricStatus();
        if (status.deviceAuth) {
          const ok = await appLock.authenticate(
            t('reauth.title'),
            t('reauth.localSub'),
          );
          if (!ok) {
            return false;
          }
        }
      } catch {
        // no biometric available: the server check below still applies
      }
    }
    setStep('choose');
    setPassword('');
    setDigits(emptyCode());
    setSent(null);
    setError(null);
    setVisible(true);
    auth
      .config()
      .then(c => setGoogleId(c.google_web_client_id))
      .catch(() => undefined);
    return new Promise<boolean>(resolve => {
      resolver.current = resolve;
    });
  }, [auth, prefs.appLock, prefs.lockBiometric, t]);

  useEffect(() => setReauthHandler(open), [open]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      finish(true);
    } catch (e) {
      if (!(e instanceof GoogleSignInError && e.code === 'CANCELLED')) {
        setError(authError(e, t));
      }
      setDigits(emptyCode());
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      setSent(await auth.reauthSendCode());
      setStep('code');
    } catch (e) {
      setError(authError(e, t));
    } finally {
      setBusy(false);
    }
  };

  const hasPassword = !!user?.providers.includes('password');
  const hasGoogle =
    !!user?.providers.includes('google') &&
    !!googleId &&
    googleSignIn.isSupported();

  return (
    <Sheet
      visible={visible}
      onClose={() => finish(false)}
      title={t('reauth.title')}
      subtitle={t('reauth.sub')}
    >
      {step === 'choose' ? (
        <View>
          {hasPassword ? (
            <BigActionButton
              glyph="key"
              label={t('reauth.usePassword')}
              onPress={() => setStep('password')}
              style={styles.mb}
              testID="reauth-use-password"
            />
          ) : null}
          <BigActionButton
            glyph="mail"
            label={t('reauth.sendCode')}
            hint={t('reauth.sendCodeHint')}
            variant={hasPassword ? 'secondary' : 'primary'}
            onPress={sendCode}
            loading={busy}
            style={styles.mb}
            testID="reauth-send-code"
          />
          {hasGoogle ? (
            <BigActionButton
              glyph="google"
              label={t('reauth.useGoogle')}
              variant="secondary"
              onPress={() =>
                run(async () => {
                  const tok = await googleSignIn.signIn(googleId as string);
                  await confirmIdentity({ google_id_token: tok });
                })
              }
              style={styles.mb}
              testID="reauth-google"
            />
          ) : null}
        </View>
      ) : null}

      {step === 'password' ? (
        <View>
          <TextField
            label={t('auth.password')}
            value={password}
            onChangeText={v => {
              setError(null);
              setPassword(v);
            }}
            secureTextEntry
            autoCapitalize="none"
            autoFocus
            testID="reauth-password"
          />
          <BigActionButton
            glyph="check"
            label={t('reauth.check')}
            onPress={() => run(() => confirmIdentity({ password }))}
            disabled={!password}
            loading={busy}
            style={styles.mb}
            testID="reauth-password-submit"
          />
        </View>
      ) : null}

      {step === 'code' ? (
        <View>
          <Text style={[type.lead, styles.mb, { color: colors.text }]}>
            {t('reauth.codeSent', { to: sent?.hint ?? '' })}
          </Text>
          <CodeInput
            value={digits}
            onChange={d => {
              setError(null);
              setDigits(d);
            }}
            onComplete={code => run(() => confirmIdentity({ code }))}
            error={!!error}
            disabled={busy}
          />
          <BigActionButton
            glyph="check"
            label={t('reauth.check')}
            onPress={() =>
              run(() => confirmIdentity({ code: digits.join('') }))
            }
            disabled={digits.join('').length !== CODE_LENGTH}
            loading={busy}
            style={styles.mb}
            testID="reauth-code-submit"
          />
        </View>
      ) : null}

      {error ? <InfoNote tone="warning" text={error} /> : null}
      {step !== 'choose' ? (
        <BigActionButton
          glyph="chevronLeft"
          label={t('reauth.otherWay')}
          variant="secondary"
          onPress={() => {
            setError(null);
            setStep('choose');
          }}
          style={styles.mb}
          testID="reauth-other-way"
        />
      ) : null}
      <BigActionButton
        glyph="close"
        label={t('common.cancel')}
        variant="secondary"
        onPress={() => finish(false)}
        testID="reauth-cancel"
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
});
