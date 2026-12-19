import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { avatarColors, useTheme } from '../theme';
import { initials } from '../utils/labels';

/**
 * Round avatar with initials on a pastel colour chosen from a stable hash of the name
 * (WhatsApp-style). `muted` = unknown person → neutral grey.
 */
export function Avatar({
  name,
  size = 44,
  muted,
}: {
  name: string | null | undefined;
  size?: number;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const pal = muted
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
      <Text
        allowFontScaling={false}
        style={[styles.text, { fontSize: size * 0.38, color: pal.fg }]}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { fontWeight: '700' },
});
