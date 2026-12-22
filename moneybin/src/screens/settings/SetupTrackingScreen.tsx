import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, IconTile, Row, Screen, Section, Tag } from '../../components';
import { spacing, type, useTheme } from '../../theme';
import { usePrefs } from '../../state/PrefsContext';
import { useTrackingSetup } from '../../services/trackingSetup';
import { CoverageDashboard } from './CoverageCard';
import { TrackingDetails } from './TrackingScreens';
import { TrackingWizard } from './TrackingWizard';

/** One clear status card: Working (green) or Needs a permission (amber), with one short line. */
export function TrackingStatusCard({
  working,
}: {
  working: boolean;
}) {
  const { t } = usePrefs();
  const { colors } = useTheme();
  return (
    <Card style={styles.status}>
      <View style={styles.row} testID="tracking-status">
        <IconTile icon={working ? 'check' : 'alert'} tone={working ? 'in' : 'warn'} />
        <View style={styles.mid}>
          <Text style={[type.bodyStrong, { color: colors.text }]}>
            {t('v4.tracking')}
          </Text>
          <Text
            style={[type.caption, { color: colors.textMuted }]}
            testID="tracking-intro"
          >
            {t('set5.tracking.intro')}
          </Text>
        </View>
        <Tag
          tone={working ? 'in' : 'warn'}
          label={t(working ? 'v6s.track.working' : 'v6s.track.needs')}
        />
      </View>
    </Card>
  );
}

/** Settings → Tracking: the status card, the one button, the coverage rows, and "Troubleshooting" collapsed at the bottom. */
export function SetupTrackingScreen(_: { params?: unknown }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  const setup = useTrackingSetup();
  const working = !setup.supported || (setup.allOn && setup.ready);
  return (
    <Screen back title={t('v4.tracking')}>
      <TrackingStatusCard working={working} />
      <TrackingWizard setup={setup} />
      <CoverageDashboard />
      <Section>
        <Row
          compact
          glyph="settings"
          tone="slate"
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

const styles = StyleSheet.create({
  status: { marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center' },
  mid: { flex: 1, marginHorizontal: spacing.md },
});
