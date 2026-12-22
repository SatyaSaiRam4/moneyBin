import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  BigActionButton,
  Card,
  Chip,
  InfoNote,
  ListRow,
  PinDots,
  PinPad,
  Screen,
  SectionHeader,
  Sheet,
  StepHeader,
  SwitchRow,
  type PinKey,
} from '../../components';
import { appLock, type BiometricStatus } from '../../native/appLock';
import { usePrefs, type Prefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { FingerprintSetting } from './FingerprintSetting';

/** 'create' = add a PIN to a fingerprint-only lock (same steps as 'enable'). */
type Flow = null | 'enable' | 'disable' | 'change' | 'create';

/** F05 settings: app lock, PIN, biometric unlock, lock timeout, FLAG_SECURE. */
export function SecurityScreen() {
  const { prefs, update, t } = usePrefs();
  const { colors } = useTheme();
  const { show } = useToast();
  const [bio, setBio] = useState<BiometricStatus | null>(null);
  const [flow, setFlow] = useState<Flow>(null);
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const loadPin = () => {
    appLock
      .hasPin()
      .then(setHasPin)
      .catch(() => setHasPin(false));
  };

  useEffect(() => {
    appLock.getBiometricStatus().then(setBio);
    loadPin();
  }, []);

  /** Confirm identity with biometrics/screen lock if possible (used before disabling). */
  const confirmWithBiometric = async (): Promise<boolean> => {
    if (!prefs.lockBiometric || !bio?.deviceAuth) {
      return false;
    }
    try {
      return await appLock.authenticate(
        t('lock.promptTitle'),
        t('security.confirmSub'),
      );
    } catch {
      return false;
    }
  };

  const disable = async () => {
    await appLock.clearPin().catch(() => undefined);
    update({ appLock: false });
    show({ message: t('security.lockOff') });
  };

  return (
    <Screen back title={t('security.title')}>
      {!prefs.appLock ? (
        <BigActionButton
          glyph="lock"
          label={t('security.appLock')}
          hint={t('security.appLockSub')}
          onPress={() => setFlow('enable')}
          style={styles.mbL}
          testID="security-turn-on"
        />
      ) : null}
      <Card style={styles.card}>
        <SwitchRow
          title={t('security.appLock')}
          subtitle={t('security.appLockSub')}
          value={prefs.appLock}
          onValueChange={async v => {
            if (v) {
              setFlow('enable');
            } else if (await confirmWithBiometric()) {
              disable();
            } else if (hasPin !== false) {
              setFlow('disable');
            } else {
              // fingerprint-only lock: only the fingerprint / screen lock can turn it off
              show({ message: t('lk.notDone') });
            }
          }}
        />
        {prefs.appLock ? (
          <>
            <ListRow
              title={
                hasPin === false ? t('lk.makePin') : t('security.changePin')
              }
              chevron
              onPress={() => setFlow(hasPin === false ? 'create' : 'change')}
              testID="security-pin"
            />
            <View style={styles.timeout}>
              <Text style={[type.body, styles.mbSm, { color: colors.text }]}>
                {t('security.lockAfter')}
              </Text>
              <View style={styles.chips}>
                {([0, 1, 5, 15] as Prefs['lockTimeoutMin'][]).map(n => (
                  <Chip
                    key={n}
                    label={
                      n === 0
                        ? t('security.immediately')
                        : t('security.minutes', { n })
                    }
                    selected={prefs.lockTimeoutMin === n}
                    onPress={() => update({ lockTimeoutMin: n })}
                  />
                ))}
              </View>
            </View>
          </>
        ) : null}
        <FingerprintSetting onChanged={loadPin} />
      </Card>

      <SectionHeader title={t('security.privacy')} />
      <Card style={styles.card}>
        <SwitchRow
          title={t('security.hideRecents')}
          subtitle={t('security.hideRecentsSub')}
          value={prefs.hideInRecents}
          onValueChange={v => {
            update({ hideInRecents: v });
            appLock.setSecureWindow(v);
          }}
        />
      </Card>
      <InfoNote text={t('security.note')} />

      <PinFlowSheet
        flow={flow}
        onClose={() => setFlow(null)}
        onDone={async (kind, pin) => {
          if (kind === 'disable') {
            await disable();
          } else if (pin) {
            await appLock.setPin(pin);
            update({ appLock: true, pinLength: pin.length });
            setHasPin(true);
            show({
              message: t(
                kind === 'enable' ? 'security.lockOn' : 'security.pinChanged',
              ),
            });
          }
          setFlow(null);
          if (
            kind === 'enable' &&
            prefs.lockBiometric &&
            bio?.biometric === 'available'
          ) {
            // fingerprint is on by default: check it once, so it is never "on" without a good scan
            const r = await appLock.authenticateResult(
              t('lk.fpCheckTitle'),
              t('lk.fpCheckSub'),
            );
            if (r !== 'success') {
              update({ lockBiometric: false });
            }
          }
        }}
      />
    </Screen>
  );
}

type Step = 'current' | 'new' | 'confirm';

/** Verify current PIN and/or create a new one (entered twice). */
function PinFlowSheet({
  flow,
  onClose,
  onDone,
}: {
  flow: Flow;
  onClose: () => void;
  onDone: (kind: Exclude<Flow, null>, pin?: string) => void;
}) {
  const { prefs, t } = usePrefs();
  const { colors } = useTheme();
  const [step, setStep] = useState<Step>('new');
  const [len, setLen] = useState<4 | 6>(4);
  const [pin, setPin] = useState('');
  const [first, setFirst] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (flow) {
      setStep(flow === 'enable' || flow === 'create' ? 'new' : 'current');
      setPin('');
      setFirst('');
      setError(null);
      setLen(4);
    }
  }, [flow]);

  const target =
    step === 'current' ? Math.min(6, Math.max(4, prefs.pinLength || 4)) : len;

  const submit = async (value: string) => {
    if (!flow) {
      return;
    }
    if (step === 'current') {
      setBusy(true);
      const r = await appLock.verifyPin(value).finally(() => setBusy(false));
      setPin('');
      if (!r.ok) {
        setError(
          r.lockedForMs > 0
            ? t('lock.tooMany', { s: Math.ceil(r.lockedForMs / 1000) })
            : t('lock.wrongPin'),
        );
        return;
      }
      if (flow === 'disable') {
        onDone('disable');
        return;
      }
      setStep('new');
      setError(null);
      return;
    }
    if (step === 'new') {
      setFirst(value);
      setPin('');
      setStep('confirm');
      return;
    }
    if (value !== first) {
      setPin('');
      setFirst('');
      setStep('new');
      setError(t('security.pinMismatch'));
      return;
    }
    onDone(flow, value);
  };

  const onKey = (k: PinKey) => {
    if (busy) {
      return;
    }
    if (k === 'del') {
      setPin(p => p.slice(0, -1));
      return;
    }
    if (k === 'bio') {
      return;
    }
    setError(null);
    const next = (pin + k).slice(0, target);
    setPin(next);
    if (next.length === target) {
      submit(next);
    }
  };

  const title =
    step === 'current'
      ? t('security.enterCurrent')
      : step === 'new'
      ? t('security.createPin')
      : t('security.confirmPin');
  const why =
    step === 'current'
      ? t('sec.currentWhy')
      : step === 'new'
      ? t('sec.pinWhy')
      : t('sec.againWhy');
  // Steps shown to the user: [current] → new → again (turning off has only "current").
  const order: Step[] =
    flow === 'enable' || flow === 'create'
      ? ['new', 'confirm']
      : flow === 'change'
      ? ['current', 'new', 'confirm']
      : ['current'];

  return (
    <Sheet
      visible={flow !== null}
      onClose={onClose}
      title={t('security.title')}
    >
      <StepHeader
        step={Math.max(1, order.indexOf(step) + 1)}
        total={order.length}
        title={title}
        subtitle={why}
      />
      {step === 'new' ? (
        <>
          <Text style={[type.small, styles.mbSm, { color: colors.textMuted }]}>
            {t('security.pinLength')}
          </Text>
          <View style={[styles.chips, styles.mbSm]}>
            {([4, 6] as const).map(n => (
              <Chip
                key={n}
                label={t('security.digits', { n })}
                selected={len === n}
                onPress={() => {
                  setLen(n);
                  setPin('');
                }}
              />
            ))}
          </View>
        </>
      ) : null}
      <PinDots length={target} filled={pin.length} error={!!error} />
      <Text
        style={[
          type.small,
          styles.err,
          { color: error ? colors.moneyOut : colors.textMuted },
        ]}
        accessibilityLiveRegion="polite"
      >
        {error ?? (step === 'new' ? t('security.pinHint') : ' ')}
      </Text>
      <PinPad
        onKey={onKey}
        biometricLabel={t('lock.useFingerprint')}
        deleteLabel={t('common.delete')}
        disabled={busy}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.xs },
  timeout: { paddingVertical: spacing.md },
  mbSm: { marginBottom: spacing.sm },
  mbL: { marginBottom: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  err: { textAlign: 'center', minHeight: 18, marginBottom: spacing.md },
});
