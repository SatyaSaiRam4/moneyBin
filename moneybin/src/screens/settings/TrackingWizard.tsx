import type { IconName } from '../../components/Icon';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Icon,
  PrimaryButton,
  Row,
  Section,
  TextButton,
} from '../../components';
import type { StringKey } from '../../i18n';
import {
  SETUP_STEPS,
  useTrackingSetup,
  type SetupDeps,
  type SetupStep,
  type TrackingSetup,
} from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useStyles } from '../../theme';
import type { Palette } from '../../theme';

const COPY: Record<SetupStep, { title: StringKey; glyph: IconName }> = {
  alerts: { title: 'setup.step.alerts', glyph: 'bell' },
  sms: { title: 'setup.step.sms', glyph: 'mail' },
  access: { title: 'setup.step.access', glyph: 'phone' },
  battery: { title: 'setup.step.battery', glyph: 'bolt' },
};

/**
 * Tracking, one hero: "Turn everything on" while something is off, a green check and "All on"
 * when it is all on. Only the steps that are still off are listed. Used by Settings → Tracking
 * and right after sign-up (onboarding passes onDone / onLater).
 */
export function TrackingWizard({
  onDone,
  onLater,
  deps,
  setup: given,
}: {
  /** Shown as "Continue" (onboarding). */
  onDone?: () => void;
  /** Shown as "Do this later" (onboarding). */
  onLater?: () => void;
  deps?: SetupDeps;
  /** Share one setup state with the caller. */
  setup?: TrackingSetup;
}) {
  const own = useTrackingSetup(deps);
  const s = given ?? own;
  const { t } = usePrefs();
  const styles = useStyles(makeStyles);

  if (!s.supported) {
    return (
      <View style={styles.hero}>
        <Text style={styles.line}>{t('setup.notAndroid')}</Text>
        {onDone ? (
          <PrimaryButton
            label={t('common.continue')}
            onPress={onDone}
            testID="setup-continue"
          />
        ) : null}
      </View>
    );
  }

  const off = SETUP_STEPS.filter(k => !s.status[k]);
  const anyOn = off.length < SETUP_STEPS.length;
  const smsStuck = !s.status.sms && s.tried.has('sms');
  const done = s.allOn && s.ready;

  return (
    <>
      <View style={styles.hero}>
        <View style={styles.badge}>
          {done ? (
            <Icon name="check" size={36} color={styles.badgeIcon.color} />
          ) : (
            <Text style={styles.badgeGlyph} allowFontScaling={false}>
              ⚡
            </Text>
          )}
        </View>
        {done ? (
          <Text style={styles.allOn} testID="setup-all-on">
            {t('setup.allOn')}
          </Text>
        ) : (
          <>
            <PrimaryButton
              label={anyOn ? t('setup.btnLeft') : t('setup.btn')}
              loading={s.running && !s.current}
              disabled={s.running}
              onPress={s.turnOn}
              testID="setup-turn-on"
            />
            <Text style={styles.caption} testID="setup-why">
              {t('v4.privacyLine')}
            </Text>
          </>
        )}
      </View>

      {!done && off.length > 0 ? (
        <Section>
          {off.map(k => (
            <Row
              key={k}
              compact
              glyph={COPY[k].glyph}
              title={t(COPY[k].title)}
              value={s.current === k ? '…' : undefined}
              right={
                s.current === k ? undefined : (
                  <TextButton
                    label={t('setup.turnOn')}
                    disabled={s.running}
                    onPress={() => s.doStep(k)}
                    testID={`setup-do-${k}`}
                  />
                )
              }
              testID={`setup-step-${k}`}
            />
          ))}
        </Section>
      ) : null}

      {smsStuck ? (
        <Section>
          <Row
            compact
            glyph="alert"
            title={t('setup.openAppInfo')}
            onPress={s.openAppSettings}
            testID="setup-open-app-info"
          />
        </Section>
      ) : null}

      {s.status.sms && s.smsFound != null && s.smsFound > 0 ? (
        <Text style={styles.caption} testID="setup-found">
          {t('setup.found', { n: s.smsFound })}
        </Text>
      ) : null}

      {onDone ? (
        <PrimaryButton
          label={t('common.continue')}
          variant={s.allOn ? 'primary' : 'soft'}
          onPress={onDone}
          style={styles.mt}
          testID="setup-continue"
        />
      ) : null}
      {onLater && !s.allOn ? (
        <TextButton
          label={t('setup.later')}
          onPress={onLater}
          style={styles.later}
          testID="setup-later"
        />
      ) : null}
    </>
  );
}

const makeStyles = (c: Palette) => ({
  ...StyleSheet.create({
    hero: { alignItems: 'center', paddingVertical: spacing.xl },
    badge: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xl,
    },
    badgeGlyph: { fontSize: 36, lineHeight: 44 },
    allOn: { ...type.heading, color: c.accent },
    line: { ...type.body, color: c.text, textAlign: 'center' },
    caption: {
      ...type.caption,
      color: c.textMuted,
      textAlign: 'center',
      marginTop: spacing.md,
    },
    mt: { marginTop: spacing.xl },
    later: { alignSelf: 'center', marginTop: spacing.sm },
  }),
  badgeIcon: { color: c.accent },
});
