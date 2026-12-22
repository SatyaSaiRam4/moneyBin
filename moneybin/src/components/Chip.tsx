import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CHIP_HEIGHT, radii, spacing, toneColors, type, useStyles, useTheme } from '../theme';
import type { Palette, ToneName } from '../theme';
import { Icon, type IconName } from './Icon';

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
  /** Colour when selected (default the app accent). */
  tone?: ToneName;
  testID?: string;
}

/**
 * Filter / quick-pick chip (final polish v6): 36 high, 1 px border when not selected,
 * filled with its tone (white text) when selected.
 */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  compact,
  icon,
  dropdown,
  tone = 'accent',
  testID,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const pal = toneColors(colors, tone);
  const fill = tone === 'accent' ? colors.accent : pal.fg;
  const fg = selected ? colors.surface : colors.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        compact && styles.compact,
        selected && { backgroundColor: fill, borderColor: fill },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.inner}>
        {icon ? (
          <Icon
            name={icon}
            size={16}
            color={selected ? fg : pal.fg}
            style={styles.lead}
          />
        ) : null}
        <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
          {label}
        </Text>
        {dropdown ? (
          <Icon
            name="chevronDown"
            size={12}
            color={selected ? fg : colors.textMuted}
            style={styles.trail}
          />
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    chip: {
      minHeight: CHIP_HEIGHT,
      paddingHorizontal: spacing.md + 2,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.borderStrong,
      backgroundColor: c.surface,
      justifyContent: 'center',
      marginRight: spacing.sm,
      marginBottom: spacing.sm,
    },
    compact: { minHeight: CHIP_HEIGHT, paddingHorizontal: spacing.md },
    pressed: { opacity: 0.75 },
    inner: { flexDirection: 'row', alignItems: 'center' },
    lead: { marginRight: spacing.xs + 2 },
    trail: { marginLeft: spacing.xs + 2 },
    text: { ...type.label, fontSize: 14, fontWeight: '600' },
  });
