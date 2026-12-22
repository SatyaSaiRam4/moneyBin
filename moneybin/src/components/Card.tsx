import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radii, spacing, useStyles } from '../theme';
import type { Palette } from '../theme';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'default' | 'gold' | 'raised' | 'flat'; // 'gold' = accent-highlighted
  onPress?: () => void;
  accessibilityLabel?: string;
  padded?: boolean;
  testID?: string;
}

export function Card({
  children,
  style,
  variant = 'default',
  onPress,
  accessibilityLabel,
  padded = true,
  testID,
}: Props) {
  const styles = useStyles(makeStyles);
  const base = [
    styles.card,
    padded && styles.padded,
    variant === 'gold' && styles.gold,
    variant === 'raised' && styles.raised,
    variant === 'flat' && styles.flat,
    style,
  ];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [...base, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View style={base} testID={testID}>{children}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
    },
    padded: { padding: spacing.md + 2 },
    /** Highlighted card (accent-tinted border). */
    gold: { borderColor: c.hairlineGold, backgroundColor: c.surface },
    /** v4: no shadows on cards; `raised` is now the same hairline card. */
    raised: { backgroundColor: c.surface },
    flat: {
      backgroundColor: c.surface2,
      borderColor: 'transparent',
      shadowOpacity: 0,
      elevation: 0,
    },
    pressed: { opacity: 0.85 },
  });
