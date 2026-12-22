import React, { useState } from 'react';
import { Text } from 'react-native';
import { Row, Screen, Section } from '../../components';
import { spacing, type, useTheme } from '../../theme';
import { usePrefs } from '../../state/PrefsContext';
import { CoverageDashboard } from './CoverageCard';
import { TrackingDetails } from './TrackingScreens';
import { TrackingWizard } from './TrackingWizard';

/** Settings → Tracking: the hero, and "Troubleshooting" collapsed at the bottom. */
export function SetupTrackingScreen(_: { params?: unknown }) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Screen back title={t('v4.tracking')}>
      <Text
        style={[type.body, { color: colors.textMuted, marginBottom: spacing.lg }]}
        testID="tracking-intro"
      >
        {t('set5.tracking.intro')}
      </Text>
      <TrackingWizard />
      <CoverageDashboard />
      <Section>
        <Row
          compact
          glyph="settings"
          title={t('v4.troubleshooting')}
          value={open ? '−' : '+'}
          chevron={false}
          onPress={() => setOpen(o => !o)}
          testID="setup-details"
        />
      </Section>
      {open ? <TrackingDetails /> : null}
    </Screen>
  );
}
