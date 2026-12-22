import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  CARD_BORDER,
  CARD_PAD,
  radii,
  toneColors,
  useStyles,
  useTheme,
  withAlpha,
} from '../theme';
import type { Palette, ToneName } from '../theme';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'default' | 'gold' | 'raised' | 'flat'; // 'gold' = accent-highlighted
  onPress?: () => void;
  accessibilityLabel?: string;
  padded?: boolean;
  testID?: string;
}

/**
 * The one card: white surface, radius 16, a visible 1 px `border`, padding 14. Lists, forms and
 * facts all sit in this card so every screen has the same edges (final polish v6).
 */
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
    <View style={base} testID={testID}>
      {children}
    </View>
  );
}

/**
 * Hero / summary card: a soft two-layer tint of one tone (light wash on top, a slightly deeper
 * band at the bottom) with a 1 px tone border (~25 % alpha). Never half covered: the tint fills
 * the whole card.
 */
export function HeroCard({
  children,
  tone = 'accent',
  style,
  testID,
  onPress,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  tone?: ToneName;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const pal = toneColors(colors, tone);
  const frame: StyleProp<ViewStyle> = [
    heroStyles.card,
    {
      backgroundColor: colors.surface,
      borderColor: withAlpha(pal.fg, 0.25),
    },
    style,
  ];
  const layers = (
    <>
      <View
        pointerEvents="none"
        style={[heroStyles.wash, { backgroundColor: pal.bg }]}
        testID={testID ? `${testID}-tint` : 'hero-tint'}
      />
      <View
        pointerEvents="none"
        style={[heroStyles.band, { backgroundColor: withAlpha(pal.deep, 0.55) }]}
      />
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={({ pressed }) => [frame, pressed && heroStyles.pressed]}
      >
        {layers}
        {children}
      </Pressable>
    );
  }
  return (
    <View
      style={frame}
      testID={testID}
      accessible={accessibilityLabel ? true : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {layers}
      {children}
    </View>
  );
}

const heroStyles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    borderWidth: CARD_BORDER,
    padding: CARD_PAD,
    overflow: 'hidden',
  },
  wash: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    opacity: 0.7,
  },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '38%',
  },
  pressed: { opacity: 0.9 },
});

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.surface,
      borderRadius: radii.card,
      borderWidth: CARD_BORDER,
      borderColor: c.border,
    },
    padded: { padding: CARD_PAD },
    /** Highlighted card (accent-tinted border). */
    gold: { borderColor: c.hairlineGold, backgroundColor: c.surface },
    raised: { backgroundColor: c.surface },
    flat: {
      backgroundColor: c.surface2,
      borderColor: c.border,
      shadowOpacity: 0,
      elevation: 0,
    },
    pressed: { opacity: 0.85 },
  });
