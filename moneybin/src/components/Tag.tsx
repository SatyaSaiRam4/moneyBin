import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radii, spacing, type, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import type { Tone } from './Premium';

/**
 * TEMPORARY SHIM (design builder D2): a small rounded chip. The lead replaces this file with D1's version
 * (same props: label, tone, icon).
 */
export function Tag({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: Tone | 'neutral';
  icon?: IconName;
}) {
  const { colors: c } = useTheme();
  const map: Record<string, [string, string]> = {
    neutral: [c.surface3, c.textMuted],
    in: [c.moneyInBg, c.moneyIn],
    out: [c.moneyOutBg, c.moneyOut],
    danger: [c.moneyOutBg, c.moneyOut],
    rose: [c.moneyOutBg, c.moneyOut],
    warn: [c.warningBg, c.warning],
    gold: [c.warningBg, c.warning],
    info: [c.infoBg, c.info],
    slate: [c.infoBg, c.info],
    violet: [c.infoBg, c.info],
    accent: [c.accentSoft, c.accent],
    teal: [c.accentSoft, c.accent],
  };
  const [bg, fg] = map[tone] ?? map.neutral;
  return (
    <View style={[styles.tag, { backgroundColor: bg }]} accessible accessibilityLabel={label}>
      {icon ? <Icon name={icon} size={12} color={fg} style={styles.lead} /> : null}
      <Text style={[type.caption, styles.text, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  lead: { marginRight: spacing.xxs },
  text: { fontWeight: '700' },
});
