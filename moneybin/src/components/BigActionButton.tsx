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
import { BUTTON_HEIGHT, radii, spacing, type, useStyles, useTheme } from '../theme';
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
    ? colors.onAccent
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
      {icon ? (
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
            <Icon name={icon!} size={20} color={primary ? colors.onAccent : colors.accent} />
          )}
        </View>
      ) : null}
      <View style={styles.textCol}>
        {loading ? (
          <ActivityIndicator color={fg} />
        ) : (
          <Text style={[styles.label, { color: fg }]}>{label}</Text>
        )}
      </View>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    base: {
      minHeight: BUTTON_HEIGHT,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'stretch',
    },
    primary: { backgroundColor: c.accent },
    secondary: { backgroundColor: c.accentSoft },
    danger: { borderWidth: 1, borderColor: c.moneyOut, backgroundColor: c.surface },
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    disabled: { opacity: 0.4 },
    medal: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.sm,
    },
    medalPrimary: { backgroundColor: 'transparent' },
    medalSecondary: { backgroundColor: 'transparent' },
    glyph: { fontSize: 22, lineHeight: 28 },
    textCol: { justifyContent: 'center', flexShrink: 1 },
    label: { ...type.bodyStrong, textAlign: 'center' },
  });
