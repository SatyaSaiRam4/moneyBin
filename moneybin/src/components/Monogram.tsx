import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';

/** The MoneyTrack mark: a white "M" on a solid emerald rounded square (matches the app icon). */
export function Monogram({ size = 88 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel="MoneyTrack"
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius: size * 0.26,
          backgroundColor: colors.accent,
        },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[
          styles.m,
          {
            color: colors.onAccent,
            fontSize: size * 0.5,
            lineHeight: size * 0.62,
          },
        ]}
      >
        M
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  m: { fontWeight: '800', textAlign: 'center' },
});
