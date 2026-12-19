import React from 'react';
import { Image, StyleSheet } from 'react-native';

/** The MoneyTrack logo (the same artwork as the app icon: Maya, the rupee and the growth arrow). */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOGO = require('../assets/logo.png');

export function Monogram({ size = 88 }: { size?: number }) {
  return (
    <Image
      source={LOGO}
      accessible
      accessibilityRole="image"
      accessibilityLabel="MoneyTrack"
      style={[styles.logo, { width: size, height: size }]}
      resizeMode="contain"
    />
  );
}

const styles = StyleSheet.create({
  logo: { backgroundColor: 'transparent' },
});
