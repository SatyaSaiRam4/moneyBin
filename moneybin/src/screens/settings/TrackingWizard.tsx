import type { IconName } from '../../components/Icon';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  Icon,
  IconTile,
  PrimaryButton,
  Tag,
  Row,
  Section,
  TextButton,
} from '../../components';
import type { StringKey } from '../../i18n';
import {
  REQUIRED_STEPS,
  SETUP_STEPS,
  requiredOn,
  useTrackingSetup,
  type SetupDeps,
  type SetupStep,
  type TrackingSetup,
} from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useStyles, useTheme } from '../../theme';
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
 * and right after sign-up (onboarding passes onDone: required permissions gate Continue).
 */
export function TrackingWizard({
  onDone,
  deps,
  setup: given,
}: {
  /** Shown as "Continue" (onboarding). */
  onDone?: () => void;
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

  if (onDone) {
    return <RequiredPermissions setup={s} onDone={onDone} />;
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
            <Icon name="check" size={26} color={styles.badgeIcon.color} />
          ) : (
            <Icon name="bolt" size={26} color={styles.badgeIcon.color} />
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
          tone="warn"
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

    </>
  );
}

const WHY: Record<SetupStep, StringKey> = {
  alerts: 'perm.why.alerts',
  sms: 'perm.why.sms',
  access: 'perm.why.access',
  battery: 'perm.why.battery',
};

/**
 * Onboarding: the permissions tracking cannot work without are REQUIRED. Each line has a plain
 * reason and "Allow"; once the phone has said no for good, "Open settings". Continue stays off until
 * every required one is on. (Optional ones, like keeping the app running, can be skipped.)
 */
function RequiredPermissions({
  setup: s,
  onDone,
}: {
  setup: TrackingSetup;
  onDone: () => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const ok = requiredOn(s.status);
  return (
    <View testID="setup-required">
      {SETUP_STEPS.map(k => {
        const req = REQUIRED_STEPS.includes(k);
        const on = s.status[k];
        const blocked = !on && s.tried.has(k);
        return (
          <View key={k} style={styles.perm} testID={`setup-step-${k}`}>
            <IconTile icon={COPY[k].glyph} tone={on ? 'in' : req ? 'warn' : 'slate'} />
            <View style={styles.permMid}>
              <View style={styles.permHead}>
                <Text style={[type.bodyStrong, styles.permTitle, { color: colors.text }]}>
                  {t(COPY[k].title)}
                </Text>
                <Tag
                  tone={req ? 'warn' : 'neutral'}
                  label={t(req ? 'perm.required' : 'perm.optional')}
                  testID={`setup-tag-${k}`}
                />
              </View>
              <Text style={[type.caption, { color: colors.textMuted }]}>
                {t(WHY[k])}
              </Text>
            </View>
            {on ? (
              <Tag tone="in" icon="check" label={t('setup.isOn')} />
            ) : blocked ? (
              <TextButton
                label={t('perm.openSettings')}
                disabled={s.running}
                onPress={() => s.openSettings(k)}
                testID={`setup-settings-${k}`}
              />
            ) : (
              <TextButton
                label={t('perm.allow')}
                disabled={s.running}
                onPress={() => s.doStep(k)}
                testID={`setup-do-${k}`}
              />
            )}
          </View>
        );
      })}
      <Text style={styles.caption} testID="setup-why">
        {t('v4.privacyLine')}
      </Text>
      {!ok ? (
        <Text style={styles.caption} testID="setup-need-all">
          {t('perm.needAll')}
        </Text>
      ) : null}
      <PrimaryButton
        label={t('common.continue')}
        disabled={!ok}
        onPress={onDone}
        style={styles.mt}
        testID="setup-continue"
      />
    </View>
  );
}

const makeStyles = (c: Palette) => ({
  ...StyleSheet.create({
    hero: { alignItems: 'center', paddingVertical: spacing.md },
    badge: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: c.accentSoft,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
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
    mt: { marginTop: spacing.lg },
    perm: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingVertical: spacing.sm },
    permMid: { flex: 1, marginHorizontal: spacing.md },
    permHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    permTitle: { flexShrink: 1 },
  }),
  badgeIcon: { color: c.accent },
});
