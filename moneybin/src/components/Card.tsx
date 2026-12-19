import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radii, softShadow, spacing, useStyles } from '../theme';
import type { Palette } from '../theme';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'default' | 'gold' | 'raised' | 'flat'; // 'gold' = accent-highlighted
  onPress?: () => void;
  accessibilityLabel?: string;
  padded?: boolean;
}

export function Card({
  children,
  style,
  variant = 'default',
  onPress,
  accessibilityLabel,
  padded = true,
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
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [...base, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      shadowColor: c.shadow,
      ...softShadow,
    },
    padded: { padding: spacing.lg },
    /** Highlighted card (accent-tinted border). */
    gold: { borderColor: c.hairlineGold, backgroundColor: c.surface },
    raised: {
      backgroundColor: c.surface,
      shadowColor: c.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    flat: {
      backgroundColor: c.surface2,
      borderColor: 'transparent',
      shadowOpacity: 0,
      elevation: 0,
    },
    pressed: { opacity: 0.85 },
  });
