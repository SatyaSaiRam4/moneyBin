import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette, ToneName } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconTile } from './Premium';

export interface ActionBarItem {
  key: string;
  icon: IconName;
  /** Short visible label (≤ 2 words, wraps to 2 lines, never truncated). */
  label: string;
  /** Longer spoken label for TalkBack. */
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Colour of the icon tile (by meaning). Without it the icon is drawn bare in the accent colour. */
  tone?: ToneName;
  testID?: string;
}

/**
 * A row of 2–4 equal quiet actions: icon over a short label (2 lines allowed, never "…").
 * Used instead of big pastel buttons for secondary actions on a screen (one hairline card each).
 */
export function ActionBar({ items }: { items: ActionBarItem[] }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {items.map(b => (
        <Pressable
          key={b.key}
          onPress={b.disabled ? undefined : b.onPress}
          accessibilityRole="button"
          accessibilityLabel={b.accessibilityLabel ?? b.label}
          accessibilityState={{ disabled: !!b.disabled }}
          testID={b.testID}
          style={({ pressed }) => [
            styles.btn,
            pressed && styles.pressed,
            b.disabled && styles.disabled,
          ]}
        >
          {b.tone ? (
            <IconTile icon={b.icon} tone={b.tone} size={40} />
          ) : (
            <Icon name={b.icon} size={24} color={colors.accent} />
          )}
          <Text style={styles.label} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {b.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
    btn: {
      flex: 1,
      minHeight: 72,
      borderRadius: radii.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      backgroundColor: c.surface,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.sm,
      gap: spacing.xs,
    },
    pressed: { opacity: 0.8 },
    disabled: { opacity: 0.5 },
    label: { ...type.caption, color: c.text, textAlign: 'center' },
  });
