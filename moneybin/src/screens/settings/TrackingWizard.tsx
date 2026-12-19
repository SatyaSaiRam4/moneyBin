import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BigActionButton, Button, Card, Icon, InfoNote } from '../../components';
import type { StringKey } from '../../i18n';
import {
  SETUP_STEPS,
  useTrackingSetup,
  type SetupDeps,
  type SetupStep,
  type TrackingSetup,
} from '../../services/trackingSetup';
import { usePrefs } from '../../state/PrefsContext';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../../theme';
import type { Palette } from '../../theme';

const COPY: Record<SetupStep, { title: StringKey; sub: StringKey; glyph: string }> = {
  alerts: { title: 'setup.step.alerts', sub: 'setup.step.alertsSub', glyph: '🔔' },
  sms: { title: 'setup.step.sms', sub: 'setup.step.smsSub2', glyph: '✉️' },
  access: { title: 'setup.step.access', sub: 'setup.step.accessSub', glyph: '📲' },
  battery: { title: 'setup.step.battery', sub: 'setup.step.batterySub', glyph: '🔋' },
};

/**
 * ONE button that turns tracking on: plain explanation, "Turn everything on", and a live
 * checklist (✓ done / ○ not yet). Used by Settings → Set up tracking and right after sign-up.
 */
export function TrackingWizard({
  onDone,
  onLater,
  deps,
  setup: given,
}: {
  /** Shown as "Continue" once everything is on (onboarding). */
  onDone?: () => void;
  /** Shown as "Do this later" (onboarding). */
  onLater?: () => void;
  deps?: SetupDeps;
  /** Share one setup state with the caller (e.g. the Settings row). */
  setup?: TrackingSetup;
}) {
  const own = useTrackingSetup(deps);
  const s = given ?? own;
  const { t } = usePrefs();
  const styles = useStyles(makeStyles);

  if (!s.supported) {
    return (
      <>
        <InfoNote text={t('setup.notAndroid')} />
        {onDone ? (
          <BigActionButton
            label={t('common.continue')}
            icon="check"
            onPress={onDone}
            testID="setup-continue"
          />
        ) : null}
      </>
    );
  }

  const left = SETUP_STEPS.filter(k => !s.status[k]).length;
  const anyOn = left < SETUP_STEPS.length;
  const smsStuck = !s.status.sms && s.tried.has('sms');

  return (
    <>
      <Text style={styles.why} testID="setup-why">
        {t('setup.why1')}
      </Text>
      <Text style={styles.why}>{t('setup.why2')}</Text>

      {s.allOn && s.ready ? (
        <Card variant="gold" style={styles.okCard}>
          <Text style={styles.okTitle} testID="setup-all-on">
            ✓ {t('setup.allOn')}
          </Text>
          <Text style={styles.okSub}>{t('setup.allOnSub')}</Text>
        </Card>
      ) : (
        <BigActionButton
          glyph="⚡"
          label={anyOn ? t('setup.btnLeft') : t('setup.btn')}
          hint={s.running ? t('setup.working') : t('setup.btnHint')}
          loading={s.running && !s.current}
          disabled={s.running}
          onPress={s.turnOn}
          testID="setup-turn-on"
        />
      )}

      <Card padded={false} style={styles.list}>
        {SETUP_STEPS.map((k, i) => (
          <StepLine
            key={k}
            step={k}
            on={s.status[k]}
            active={s.current === k}
            last={i === SETUP_STEPS.length - 1}
            busy={s.running}
            onTurnOn={() => s.doStep(k)}
          />
        ))}
      </Card>

      {smsStuck ? (
        <Card style={styles.restricted}>
          <Text style={styles.restrictedTitle}>{t('setup.restrictedTitle')}</Text>
          <Text style={styles.restrictedBody}>{t('setup.restrictedBody2')}</Text>
          <Button
            label={t('setup.openAppInfo')}
            variant="outline"
            onPress={s.openAppSettings}
            testID="setup-open-app-info"
          />
        </Card>
      ) : null}

      <Text style={styles.mic}>{t('setup.smsWhy')}</Text>
      {s.status.sms && s.smsFound != null ? (
        <Text style={styles.found} testID="setup-found">
          {s.smsFound > 0
            ? t('setup.found', { n: s.smsFound })
            : t('setup.foundNone')}
        </Text>
      ) : null}

      <Text style={styles.mic}>{t('setup.mic')}</Text>

      {onDone ? (
        <BigActionButton
          label={t('common.continue')}
          icon="check"
          variant={s.allOn ? 'primary' : 'secondary'}
          onPress={onDone}
          style={styles.mtL}
          testID="setup-continue"
        />
      ) : null}
      {onLater && !s.allOn ? (
        <Button
          label={t('setup.later')}
          variant="ghost"
          onPress={onLater}
          testID="setup-later"
        />
      ) : null}
    </>
  );
}

function StepLine({
  step,
  on,
  active,
  last,
  busy,
  onTurnOn,
}: {
  step: SetupStep;
  on: boolean;
  active: boolean;
  last: boolean;
  busy: boolean;
  onTurnOn: () => void;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const c = COPY[step];
  const state = on ? t('setup.isOn') : active ? t('setup.waiting') : t('setup.notYet');
  return (
    <View
      style={[styles.line, !last && styles.lineDivider]}
      testID={`setup-step-${step}`}
      accessible
      accessibilityLabel={`${t(c.title)}. ${state}`}
    >
      <View style={[styles.tick, on && styles.tickOn]}>
        {on ? (
          <Icon name="check" size={16} color={colors.onAccent} />
        ) : (
          <Text style={styles.tickGlyph} allowFontScaling={false}>
            {active ? '…' : '○'}
          </Text>
        )}
      </View>
      <View style={styles.flex}>
        <Text style={styles.lineTitle}>
          {c.glyph} {t(c.title)}
        </Text>
        <Text style={[styles.lineSub, on && { color: colors.moneyIn }]}>
          {on ? t('setup.isOn') : active ? t('setup.waiting') : t(c.sub)}
        </Text>
      </View>
      {!on && !active ? (
        <Button
          label={t('setup.turnOn')}
          size="sm"
          variant="outline"
          disabled={busy}
          onPress={onTurnOn}
          testID={`setup-do-${step}`}
        />
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    why: { ...type.body, color: c.text, marginBottom: spacing.sm },
    okCard: { marginTop: spacing.md },
    okTitle: { ...type.heading, color: c.moneyIn },
    okSub: { ...type.body, color: c.textMuted, marginTop: spacing.xs },
    list: { marginTop: spacing.lg, paddingHorizontal: spacing.lg },
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: MIN_TOUCH + 16,
      paddingVertical: spacing.md,
    },
    lineDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    tick: {
      width: 32,
      height: 32,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: c.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    tickOn: { backgroundColor: c.accent, borderColor: c.accent },
    tickGlyph: { color: c.textMuted, fontSize: 16, lineHeight: 20 },
    lineTitle: { ...type.bodyStrong, color: c.text },
    lineSub: { ...type.caption, color: c.textMuted, marginTop: 2 },
    restricted: { marginTop: spacing.lg, borderRadius: radii.lg },
    restrictedTitle: { ...type.bodyStrong, color: c.warning },
    restrictedBody: {
      ...type.body,
      color: c.text,
      marginVertical: spacing.sm,
    },
    found: { ...type.bodyStrong, color: c.moneyIn, marginTop: spacing.md },
    mic: { ...type.caption, color: c.textMuted, marginTop: spacing.lg },
    mtL: { marginTop: spacing.lg },
  });
