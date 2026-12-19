import React from 'react';
import { MoreOptions, Screen } from '../../components';
import { usePrefs } from '../../state/PrefsContext';
import { TrackingDetails } from './TrackingScreens';
import { TrackingWizard } from './TrackingWizard';

/** Settings → Set up tracking: one button turns everything on; "Details" has the checks. */
export function SetupTrackingScreen(_: { params?: unknown }) {
  const { t } = usePrefs();
  return (
    <Screen
      back
      title={t('setup.title')}
      subtitle={t('setup.sub')}
      guide={{ key: 'tracking' }}
    >
      <TrackingWizard />
      <MoreOptions label={t('setup.details')} testID="setup-details">
        <TrackingDetails />
      </MoreOptions>
    </Screen>
  );
}
