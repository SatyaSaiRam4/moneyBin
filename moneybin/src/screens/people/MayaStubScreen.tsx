import React from 'react';
import { Text } from 'react-native';
import { BigActionButton, Card, Screen } from '../../components';
import { useNav } from '../../navigation/NavContext';
import type { ScreenProps } from '../../navigation/routes';
import { useT } from '../../state/PrefsContext';
import { type, useTheme } from '../../theme';

/** Placeholder for the Maya screen (built separately). Receives moneytrack://maya?context=<alert id>. */
export function MayaStubScreen(_props: ScreenProps<'Maya'>) {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  return (
    <Screen back title={t('maya.title')} subtitle={t('maya.sub')}>
      <Card>
        <Text style={[type.body, { color: colors.text }]}>{t('maya.body')}</Text>
      </Card>
      <BigActionButton
        glyph="🔔"
        label={t('maya.back')}
        onPress={() => nav.push('Notifications')}
        testID="maya-back"
      />
    </Screen>
  );
}
