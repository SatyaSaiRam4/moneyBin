import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type, useTheme } from '../theme';

/** The MoneyTrack seal: a serif "M" inside a fine double gold ring (matches the app icon). */
export function Monogram({ size = 88 }: { size?: number }) {
  const { colors } = useTheme();
  const inner = size * 0.9;
  return (
    <View
      accessible
      accessibilityLabel="MoneyTrack"
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: colors.gold,
        },
      ]}
    >
      <View
        style={[
          styles.ring,
          styles.inner,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            borderColor: colors.hairlineGold,
          },
        ]}
      >
        <Text
          allowFontScaling={false}
          style={[
            styles.m,
            {
              color: colors.gold,
              fontSize: size * 0.46,
              lineHeight: size * 0.6,
            },
          ]}
        >
          M
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { borderWidth: StyleSheet.hairlineWidth * 2 },
  m: { fontFamily: type.serif, textAlign: 'center' },
});
