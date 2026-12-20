import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BigActionButton, InfoNote, StepHeader, TextField } from '../../components';
import { googleSignIn, GoogleSignInError } from '../../native/googleSignIn';
import {
  isLikelyPhone,
  secondFactorOf,
  type AuthConfig,
  type ProofInput,
  type SecondFactorDetails,
} from '../../state/auth';
import { useT } from '../../state/PrefsContext';
import { useSession } from '../../state/SessionContext';
import { spacing, type, useTheme } from '../../theme';
import { authError } from './AuthFlow';
import { CodeInput, CODE_LENGTH, emptyCode } from './CodeInput';

type Step = 'number' | 'code' | 'second' | 'second-code' | 'recovery';

/**
 * Sign in (or sign up) with a mobile number and a 6-digit text-message code (Phase 1B).
 * If the number belongs to an account that also has Google / email, one of those must be confirmed too
 * (recycled-number protection), or the person can ask for the 7-day waiting-period recovery.
 */
export function PhoneSignIn({
  config,
  onBack,
}: {
  config: AuthConfig | null;
  onBack: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const { auth, acceptTokens } = useSession();
  const [step, setStep] = useState<Step>('number');
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [digits, setDigits] = useState(emptyCode);
  const [password, setPassword] = useState('');
  const [second, setSecond] = useState<SecondFactorDetails | null>(null);
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [recoveryAt, setRecoveryAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const wrap = async (fn: () => Promise<void>) => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof GoogleSignInError && e.code === 'CANCELLED')) {
        setError(authError(e, t));
      }
      setDigits(emptyCode());
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const send = () =>
    wrap(async () => {
      if (!isLikelyPhone(phone)) {
        setError(t('phone.badNumber'));
        return;
      }
      const r = await auth.phoneStart(phone);
      setSentTo(r.phone_masked);
      setDigits(emptyCode());
      setStep('code');
    });

  const verify = (code: string) =>
    wrap(async () => {
      try {
        acceptTokens(await auth.phoneVerify(phone, code));
      } catch (e) {
        const sf = secondFactorOf(e);
        if (!sf) {
          throw e;
        }
        setSecond(sf);
        setRecoveryAt(sf.recovery_available_at);
        setStep('second');
      }
    });

  const prove = (proof: ProofInput) =>
    wrap(async () => {
      if (!second) {
        return;
      }
      acceptTokens(await auth.phoneSecondFactor(second.challenge, proof));
    });

  const googleId = config?.google_web_client_id ?? null;
  const methods = second?.methods ?? [];

  if (step === 'number') {
    return (
      <>
        <StepHeader
          step={1}
          total={2}
          title={t('phone.title')}
          subtitle={t('phone.sub')}
        />
        <TextField
          label={t('phone.number')}
          value={phone}
          onChangeText={v => {
            setError(null);
            setPhone(v);
          }}
          keyboardType="phone-pad"
          prefix={phone.trim().startsWith('+') ? undefined : '+91'}
          placeholder="98765 43210"
          hint={t('phone.numberHint')}
          onSubmitEditing={send}
          testID="phone-number"
        />
        {error ? <InfoNote tone="warning" text={error} /> : null}
        <BigActionButton
          glyph="phone"
          label={t('phone.sendCode')}
          onPress={send}
          loading={busy}
          style={styles.mb}
          testID="phone-send"
        />
        <BigActionButton
          glyph="chevronLeft"
          label={t('phone.otherWays')}
          variant="secondary"
          onPress={onBack}
          testID="phone-back"
        />
      </>
    );
  }

  if (step === 'code') {
    return (
      <>
        <StepHeader
          step={2}
          total={2}
          title={t('phone.codeTitle')}
          subtitle={t('phone.codeSub', { to: sentTo })}
        />
        <CodeInput
          value={digits}
          onChange={d => {
            setError(null);
            setDigits(d);
          }}
          onComplete={verify}
          error={!!error}
          disabled={busy}
        />
        {error ? <InfoNote tone="warning" text={error} /> : null}
        <BigActionButton
          glyph="check"
          label={t('auth.verify')}
          onPress={() => verify(digits.join(''))}
          disabled={digits.join('').length !== CODE_LENGTH}
          loading={busy}
          style={styles.mb}
          testID="phone-verify"
        />
        <BigActionButton
          glyph="refresh"
          label={t('phone.resend')}
          variant="secondary"
          onPress={send}
          disabled={busy}
          style={styles.mb}
          testID="phone-resend"
        />
        <BigActionButton
          glyph="chevronLeft"
          label={t('phone.changeNumber')}
          variant="secondary"
          onPress={() => setStep('number')}
          testID="phone-change-number"
        />
      </>
    );
  }

  if (step === 'recovery') {
    return (
      <>
        <Text style={[type.title, { color: colors.text }]} accessibilityRole="header">
          {t('phone.recoveryTitle')}
        </Text>
        <Text style={[type.lead, styles.mv, { color: colors.text }]}>
          {t('phone.recoveryBody', {
            date: recoveryAt ? new Date(recoveryAt).toLocaleDateString() : '',
          })}
        </Text>
        <InfoNote text={t('phone.recoveryNote')} />
        <BigActionButton
          glyph="check"
          label={t('phone.recoveryOk')}
          onPress={onBack}
          testID="phone-recovery-ok"
        />
      </>
    );
  }

  // second factor
  return (
    <>
      <Text style={[type.title, { color: colors.text }]} accessibilityRole="header">
        {t('phone.secondTitle')}
      </Text>
      <Text style={[type.lead, styles.mv, { color: colors.text }]}>
        {t('phone.secondBody')}
      </Text>
      {recoveryAt ? (
        <InfoNote
          tone="gold"
          text={t('phone.recoveryPending', {
            date: new Date(recoveryAt).toLocaleDateString(),
          })}
        />
      ) : null}

      {step === 'second-code' ? (
        <View>
          <Text style={[type.body, styles.mb, { color: colors.text }]}>
            {t('reauth.codeSent', { to: emailHint ?? '' })}
          </Text>
          <CodeInput
            value={digits}
            onChange={d => {
              setError(null);
              setDigits(d);
            }}
            onComplete={code => prove({ code })}
            error={!!error}
            disabled={busy}
          />
          <BigActionButton
            glyph="check"
            label={t('reauth.check')}
            onPress={() => prove({ code: digits.join('') })}
            disabled={digits.join('').length !== CODE_LENGTH}
            loading={busy}
            style={styles.mb}
            testID="phone-second-code-submit"
          />
        </View>
      ) : (
        <View>
          {methods.includes('password') ? (
            <View style={styles.mb}>
              <TextField
                label={t('auth.password')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                testID="phone-second-password"
              />
              <BigActionButton
                glyph="key"
                label={t('reauth.check')}
                onPress={() => prove({ password })}
                disabled={!password}
                loading={busy}
                testID="phone-second-password-submit"
              />
            </View>
          ) : null}
          {methods.includes('email_code') ? (
            <BigActionButton
              glyph="mail"
              label={t('phone.secondEmail', { to: second?.email_hint ?? '' })}
              variant="secondary"
              onPress={() =>
                wrap(async () => {
                  if (!second) {
                    return;
                  }
                  const r = await auth.phoneSecondFactorSendCode(
                    second.challenge,
                  );
                  setEmailHint(r.hint);
                  setDigits(emptyCode());
                  setStep('second-code');
                })
              }
              style={styles.mb}
              testID="phone-second-email"
            />
          ) : null}
          {methods.includes('google') && googleId && googleSignIn.isSupported() ? (
            <BigActionButton
              glyph="google"
              label={t('reauth.useGoogle')}
              variant="secondary"
              onPress={() =>
                wrap(async () => {
                  const tok = await googleSignIn.signIn(googleId);
                  if (second) {
                    acceptTokens(
                      await auth.phoneSecondFactor(second.challenge, {
                        google_id_token: tok,
                      }),
                    );
                  }
                })
              }
              style={styles.mb}
              testID="phone-second-google"
            />
          ) : null}
        </View>
      )}
      {error ? <InfoNote tone="warning" text={error} /> : null}
      {!recoveryAt ? (
        <BigActionButton
          glyph="clock"
          label={t('phone.cantUse')}
          hint={t('phone.cantUseHint', { days: second?.cooling_off_days ?? 7 })}
          variant="secondary"
          onPress={() =>
            wrap(async () => {
              if (!second) {
                return;
              }
              const r = await auth.phoneRecovery(second.challenge);
              setRecoveryAt(r.available_at);
              setStep('recovery');
            })
          }
          style={styles.mb}
          testID="phone-recovery"
        />
      ) : null}
      <BigActionButton
        glyph="chevronLeft"
        label={t('phone.otherWays')}
        variant="secondary"
        onPress={onBack}
        testID="phone-second-back"
      />
    </>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
  mv: { marginVertical: spacing.md },
});
