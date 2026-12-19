import React from 'react';
import { Text, View } from 'react-native';
import { Card, ListRow, Screen } from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { RouteName } from '../../navigation/routes';
import { usePrefs } from '../../state/PrefsContext';
import type { StringKey } from '../../i18n';
import { spacing, useTheme } from '../../theme';

/**
 * Reports tab — TEMPORARY hub. The Reports builder replaces this file (keep the export name
 * `ReportsScreen`). Until then it simply links to everything that used to live under "Plan".
 */
const LINKS: { glyph: string; label: StringKey; route: RouteName }[] = [
  { glyph: '📊', label: 'shell.rep.where', route: 'ReportsClassic' },
  { glyph: '🎯', label: 'shell.rep.plan', route: 'Plan' },
  { glyph: '🔮', label: 'shell.rep.forecast', route: 'Forecast' },
  { glyph: '✅', label: 'shell.rep.health', route: 'Health' },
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
            left={<RowGlyph glyph={l.glyph} />}
            chevron
            divider={i < LINKS.length - 1}
            onPress={() => (nav.push as (n: RouteName) => void)(l.route)}
          />
        ))}
      </Card>
    </Screen>
  );
}


function RowGlyph({ glyph }: { glyph: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.accentSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: 22 }} allowFontScaling={false}>
        {glyph}
      </Text>
    </View>
  );
}
