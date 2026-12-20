import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { radii, spacing, type, useStyles, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import type { Palette } from '../theme';

interface TileProps {
  /** Picture-like emoji ("🛒"). */
  glyph: IconName;
  /** What the job is, in ≤ 5 plain words ("Who owes me / I owe"). */
  title: string;
  /** One short line with the key number or state ("They owe you ₹2,000"). */
  subtitle?: string;
  onPress: () => void;
  /** Highlight (e.g. something is in progress). */
  highlight?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

/** A big labelled tile for a main job (Home "What do you want to do?"). */
export function ActionTile({
  glyph,
  title,
  subtitle,
  onPress,
  highlight,
  accessibilityHint,
  testID,
}: TileProps) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.tile,
        highlight && styles.highlight,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.medal}>
        <Icon name={glyph} size={26} color={colors.accent} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </Pressable>
  );
}

/**
 * Lays tiles out two per row; switches to one per row when the phone's font size is large
 * (≥ 1.3×) so words never get squeezed.
 */
export function TileGrid({ children }: { children: React.ReactNode }) {
  const { fontScale } = useWindowDimensions();
  const oneColumn = fontScale >= 1.3;
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={gridStyles.grid}>
      {items.map((child, i) => (
        <View
          key={i}
          style={oneColumn ? gridStyles.full : gridStyles.half}
        >
          {child}
        </View>
      ))}
    </View>
  );
}

const gridStyles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  half: { width: '48.5%', marginBottom: spacing.md },
  full: { width: '100%', marginBottom: spacing.md },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    tile: {
      flexGrow: 1,
      minHeight: 136,
      backgroundColor: c.surface,
      borderRadius: radii.xl,
      borderWidth: 1,
      borderColor: c.border,
      padding: spacing.lg,
    },
    highlight: { borderColor: c.gold, backgroundColor: c.goldMuted },
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    medal: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.goldMuted,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.md,
    },
    glyph: { fontSize: 24, lineHeight: 30 },
    title: { ...type.button, color: c.text },
    subtitle: { ...type.caption, color: c.textMuted, marginTop: spacing.xs },
  });
