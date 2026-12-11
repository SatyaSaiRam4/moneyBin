import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { MIN_TOUCH, radii, spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  compact?: boolean;
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  compact,
}: Props) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      hitSlop={compact ? 6 : 0}
      style={({ pressed }) => [
        styles.chip,
        compact && styles.compact,
        selected && styles.selected,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.text, selected && styles.textSel]}>
        {selected ? '✓ ' : ''}
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    chip: {
      minHeight: MIN_TOUCH - 6,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      justifyContent: 'center',
      marginRight: spacing.sm,
      marginBottom: spacing.sm,
    },
    compact: { minHeight: 32, paddingHorizontal: spacing.md },
    selected: { borderColor: c.gold, backgroundColor: c.goldMuted },
    pressed: { opacity: 0.75 },
    text: { ...type.small, color: c.textMuted },
    textSel: { color: c.goldLight, fontWeight: '600' },
  });
