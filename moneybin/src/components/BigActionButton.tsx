import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BIG_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { Icon, type IconName } from './Icon';

interface Props {
  /** Words first: "Add a payment", "Scan a product". ≤ 8 words. */
  label: string;
  onPress?: () => void;
  /** A picture-like emoji shown in a circle on the left (e.g. "📷"). */
  glyph?: string;
  /** Or one of the drawn icons. */
  icon?: IconName;
  /** Optional second line, in plain words ("Point the camera at the barcode"). */
  hint?: string;
  /** primary = the one main action on the screen; secondary = clearly smaller in weight. */
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one big, full-width "do this" button of a screen (Simple UI rule 1). Always icon/emoji
 * **plus words** — never an icon on its own. ≥ 64 dp tall and grows with the font size.
 */
export function BigActionButton({
  label,
  onPress,
  glyph,
  icon,
  hint,
  variant = 'primary',
  disabled,
  loading,
  accessibilityHint,
  testID,
  style,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const primary = variant === 'primary';
  const fg = primary
    ? colors.onGold
    : variant === 'danger'
    ? colors.moneyOut
    : colors.text;
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.secondary,
        variant === 'danger' && styles.danger,
        pressed && !inactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {glyph || icon ? (
        <View
          style={[
            styles.medal,
            primary ? styles.medalPrimary : styles.medalSecondary,
          ]}
        >
          {glyph ? (
            <Text style={styles.glyph} allowFontScaling={false}>
              {glyph}
            </Text>
          ) : (
            <Icon name={icon!} size={20} color={primary ? colors.onGold : colors.gold} />
          )}
        </View>
      ) : null}
      <View style={styles.textCol}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <Text style={[styles.label, { color: fg }]}>{label}</Text>
        )}
        {hint && !loading ? (
          <Text
            style={[
              styles.hint,
              { color: primary ? colors.onGold : colors.textMuted },
            ]}
          >
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    base: {
      minHeight: BIG_TOUCH,
      borderRadius: radii.lg,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    primary: {
      backgroundColor: c.gold,
      shadowColor: c.gold,
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    secondary: {
      backgroundColor: c.surface2,
      borderWidth: 1,
      borderColor: c.hairlineGold,
    },
    danger: { borderColor: c.moneyOut, backgroundColor: c.moneyOutBg },
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    disabled: { opacity: 0.4 },
    medal: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    medalPrimary: { backgroundColor: 'rgba(255,255,255,0.28)' },
    medalSecondary: { backgroundColor: c.goldMuted },
    glyph: { fontSize: 22, lineHeight: 28 },
    textCol: { flex: 1, justifyContent: 'center' },
    label: { ...type.button },
    hint: { ...type.caption, marginTop: 2, opacity: 0.92 },
  });
