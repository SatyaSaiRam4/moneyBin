import React from 'react';
import { Card, ListRow, Medal, Screen } from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { RouteName } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import type { StringKey } from '../../i18n';
import { spacing } from '../../theme';

/**
 * Reports tab — TEMPORARY hub. The Reports builder replaces this file (keep the export name
 * `ReportsScreen`). Until then it simply links to everything that used to live under "Plan".
 */
const LINKS: { glyph: string; label: StringKey; route: RouteName }[] = [
  { glyph: '📊', label: 'shell.rep.where', route: 'ReportsClassic' },
  { glyph: '🎯', label: 'shell.rep.plan', route: 'Plan' },
  { glyph: '🔮', label: 'shell.rep.forecast', route: 'Forecast' },
  { glyph: '🗓', label: 'home.dues', route: 'UpcomingDues' },
  { glyph: '✅', label: 'shell.rep.health', route: 'Health' },
  { glyph: '🧐', label: 'settings.reviewInbox', route: 'Review' },
];

export function ReportsScreen() {
  const nav = useNav();
  const { t } = usePrefs();
  return (
    <Screen title={t('tab.reports')} subtitle={t('shell.rep.sub')}>
      <Card padded={false} style={{ paddingHorizontal: spacing.lg }}>
        {LINKS.map((l, i) => (
          <ListRow
            key={l.route}
            title={t(l.label)}
            left={<Medal glyph={l.glyph} />}
            chevron
            divider={i < LINKS.length - 1}
            onPress={() => (nav.push as (n: RouteName) => void)(l.route)}
          />
        ))}
      </Card>
    </Screen>
  );
}
