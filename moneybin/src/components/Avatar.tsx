import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type, useTheme } from '../theme';
import { initials } from '../utils/labels';

/** Initials monogram set in a thin champagne ring. */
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
  return (
    <View
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: muted ? colors.border : colors.hairlineGold,
          backgroundColor: colors.surface2,
        },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={[
          styles.inner,
          {
            width: size - 6,
            height: size - 6,
            borderRadius: (size - 6) / 2,
            borderColor: colors.border,
          },
        ]}
      >
        <Text
          style={{
            fontFamily: type.serif,
            fontSize: size * 0.36,
            color: muted ? colors.textMuted : colors.gold,
            letterSpacing: 0.5,
          }}
        >
          {initials(name)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  inner: {
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
