import React, { useState } from 'react';
import { Row, Screen, Section } from '../../components';
import { usePrefs } from '../../state/PrefsContext';
import { TrackingDetails } from './TrackingScreens';
import { TrackingWizard } from './TrackingWizard';

/** Settings → Tracking: the hero, and "Troubleshooting" collapsed at the bottom. */
export function SetupTrackingScreen(_: { params?: unknown }) {
  const { t } = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <Screen back title={t('v4.tracking')}>
      <TrackingWizard />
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
