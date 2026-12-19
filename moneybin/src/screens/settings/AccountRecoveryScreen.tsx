import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { BigActionButton, Card, InfoNote, Screen, SectionHeader } from '../../components';
import type { StringKey } from '../../i18n';
import { useNav } from '../../navigation/NavContext';
import { usePrefs } from '../../state/PrefsContext';
import { spacing, type, useTheme } from '../../theme';

const SECTIONS: Array<{ title: StringKey; body: StringKey }> = [
  { title: 'recovery.waysTitle', body: 'recovery.waysBody' },
  { title: 'recovery.passwordTitle', body: 'recovery.passwordBody' },
  { title: 'recovery.phoneTitle', body: 'recovery.phoneBody' },
  { title: 'recovery.waitTitle', body: 'recovery.waitBody' },
  { title: 'recovery.lostPhoneTitle', body: 'recovery.lostPhoneBody' },
];

/** Phase 1B "Account recovery": plain explanation of how to get back in, and the safety rules. */
export function AccountRecoveryScreen() {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const nav = useNav();
  return (
    <Screen
      back
      title={t('recovery.title')}
      subtitle={t('recovery.sub')}
      guide={{
        key: 'account-recovery',
        steps: [
          { glyph: '＋', text: t('recovery.guide.1') },
          { glyph: '🔑', text: t('recovery.guide.2') },
          { glyph: '⏳', text: t('recovery.guide.3') },
        ],
      }}
    >
      <BigActionButton
        glyph="🔑"
        label={t('recovery.addWays')}
        hint={t('recovery.addWaysHint')}
        onPress={() => nav.push('SignInWays')}
        style={styles.mb}
        testID="recovery-add-ways"
      />
      {SECTIONS.map(s => (
        <React.Fragment key={s.title}>
          <SectionHeader title={t(s.title)} />
          <Card style={styles.mb}>
            <Text style={[type.body, { color: colors.text }]}>{t(s.body)}</Text>
          </Card>
        </React.Fragment>
      ))}
      <InfoNote tone="warning" text={t('recovery.notBank')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  mb: { marginBottom: spacing.md },
});
