import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { avatarColors, useTheme } from '../theme';
import { initials } from '../utils/labels';
import { Icon } from './Icon';

/**
 * Round avatar with initials on a pastel colour chosen from a stable hash of the name
 * (WhatsApp-style). `muted` = unknown person → neutral grey.
 */
export function Avatar({
  name,
  size = 44,
  muted,
  unknown,
}: {
  name: string | null | undefined;
  size?: number;
  muted?: boolean;
  /** Nobody is named on this payment yet: a red question mark. */
  unknown?: boolean;
}) {
  const { colors } = useTheme();
  const pal = unknown
    ? { bg: colors.moneyOutBg, fg: colors.moneyOut }
    : muted
    ? { bg: colors.surface3, fg: colors.textMuted }
    : avatarColors(colors, name);
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pal.bg,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {unknown ? (
        <Icon name="help" size={size * 0.6} color={pal.fg} />
      ) : (
        <Text
          allowFontScaling={false}
          style={[styles.text, { fontSize: size * 0.38, color: pal.fg }]}
        >
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontWeight: '700' },
});
