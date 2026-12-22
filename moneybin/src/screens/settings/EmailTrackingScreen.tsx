import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, Row, Screen, Section, SwitchRow } from '../../components';
import { useNav } from '../../navigation/NavContext';
import {
  captureSources,
  type SourceState,
} from '../../native/captureSources';
import { usePrefs } from '../../state/PrefsContext';
import { useToast } from '../../state/ToastContext';
import { spacing, type, useTheme } from '../../theme';
import { formatDateTime } from '../../utils/date';

/** Settings → Tracking → Email alerts: the switch (default OFF), what it does and cannot do, and a link to the guide. */
export function EmailTrackingScreen() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const nav = useNav();
  const { show } = useToast();
  const [state, setState] = useState<SourceState | null>(null);

  const load = useCallback(async () => {
    setState((await captureSources.status()).email);
  }, []);

  useEffect(() => {
    load();
    // coming back from the phone's notification-access screen
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        load();
      }
    });
    return () => sub.remove();
  }, [load]);

  const toggle = async (on: boolean) => {
    await captureSources.setEnabled('email', on);
    await load();
    show({ message: t('cap6.email.saved') });
  };

  const note = [styles.note, type.body, { color: colors.textMuted }];
  return (
    <Screen back title={t('cap6.email.title')}>
      <Text style={note} testID="email-intro">
        {t('cap6.email.intro')}
      </Text>
      <Section>
        <SwitchRow
          glyph="mail"
          title={t('cap6.email.switch')}
          value={state?.enabled === true}
          onValueChange={toggle}
          testID="email-switch"
        />
        <Row
          compact
          title={t('cap6.email.last')}
          value={
            state?.lastCaptureAt
              ? formatDateTime(state.lastCaptureAt)
              : t('cap6.email.never')
          }
        />
      </Section>
      {state && state.enabled && !state.permitted ? (
        <View style={styles.block}>
          <Text style={note} testID="email-need-access">
            {t('cap6.email.needAccess')}
          </Text>
          <PrimaryButton
            label={t('cap6.email.openAccess')}
            onPress={() => captureSources.openPermissionSettings('email')}
            testID="email-open-access"
          />
        </View>
      ) : null}
      <Section>
        <Row
          compact
          glyph="help"
          tone="gold"
          title={t('cap6.email.guide')}
          onPress={() => nav.push('EmailGuide')}
          testID="email-guide-row"
        />
      </Section>
      <Text style={note}>{t('cap6.email.privacy')}</Text>
      <Text style={note} testID="email-limit">
        {t('cap6.email.limit')}
      </Text>
    </Screen>
  );
}

/** Steps for making Gmail / Outlook show bank emails as notifications. */
export function EmailGuideScreen() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const body = [styles.note, type.body, { color: colors.text }];
  const head = [styles.head, type.title, { color: colors.text }];
  return (
    <Screen back title={t('cap6.guide.title')}>
      <Text style={head}>{t('cap6.guide.gmail')}</Text>
      <Text style={body}>1. {t('cap6.guide.gmail1')}</Text>
      <Text style={body}>2. {t('cap6.guide.gmail2')}</Text>
      <Text style={body}>3. {t('cap6.guide.gmail3')}</Text>
      <Text style={head}>{t('cap6.guide.outlook')}</Text>
      <Text style={body}>1. {t('cap6.guide.outlook1')}</Text>
      <Text style={body}>2. {t('cap6.guide.outlook2')}</Text>
      <Text style={body}>{t('cap6.guide.other')}</Text>
      <Text style={[styles.note, type.body, { color: colors.textMuted }]} testID="guide-honest">
        {t('cap6.guide.honest')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { marginBottom: spacing.md },
  head: { marginTop: spacing.md, marginBottom: spacing.sm },
  block: { marginBottom: spacing.md },
});
