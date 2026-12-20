import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, type, useStyles } from '../theme';
import type { Palette } from '../theme';
import { Icon, type IconName } from './Icon';
import { useTheme } from '../theme';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  compact?: boolean;
  /** A drawn icon before the label. */
  icon?: IconName;
  /** A small chevron after the label (opens a list). */
  dropdown?: boolean;
}

export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  compact,
  icon,
  dropdown,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const fg = selected ? colors.accent : colors.text;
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
      <View style={styles.inner}>
        {icon ? <Icon name={icon} size={18} color={fg} style={styles.lead} /> : null}
        <Text style={[styles.text, selected && styles.textSel]}>{label}</Text>
        {dropdown ? (
          <Icon name="chevronDown" size={14} color={colors.textMuted} style={styles.trail} />
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    chip: {
      minHeight: 44,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface,
      justifyContent: 'center',
      marginRight: spacing.sm,
      marginBottom: spacing.sm,
    },
    compact: { minHeight: 36, paddingHorizontal: spacing.md },
    selected: { borderColor: c.accent, backgroundColor: c.accentSoft },
    pressed: { opacity: 0.75 },
    inner: { flexDirection: 'row', alignItems: 'center' },
    lead: { marginRight: spacing.xs + 2 },
    trail: { marginLeft: spacing.xs + 2 },
    text: { ...type.label, color: c.text },
    textSel: { color: c.accent },
  });
