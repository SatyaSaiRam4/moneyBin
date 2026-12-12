import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { MIN_TOUCH, radii, spacing, type, useStyles, useTheme } from '../theme';
import type { Palette } from '../theme';
import { Icon, type IconName } from './Icon';

interface Props {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'ghost' | 'outline' | 'danger';
  size?: 'md' | 'sm';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  disabled,
  style,
  accessibilityHint,
  testID,
}: Props) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const fg =
    variant === 'primary'
      ? colors.onGold
      : variant === 'danger'
      ? colors.moneyOut
      : colors.gold;
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={inactive ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'sm' && styles.sm,
        variant === 'primary' && styles.primary,
        variant === 'outline' && styles.outline,
        variant === 'danger' && styles.danger,
        pressed && !inactive && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.row}>
          {icon ? (
            <Icon
              name={icon}
              size={size === 'sm' ? 14 : 16}
              color={fg}
              style={styles.icon}
            />
          ) : null}
          <Text
            style={[
              size === 'sm' ? styles.labelSm : styles.label,
              { color: fg },
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    base: {
      minHeight: MIN_TOUCH,
      borderRadius: radii.pill,
      paddingHorizontal: spacing.xxl,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sm: { minHeight: MIN_TOUCH, paddingHorizontal: spacing.lg },
    primary: {
      backgroundColor: c.gold,
      shadowColor: c.gold,
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
    },
    outline: { borderWidth: 1, borderColor: c.hairlineGold },
    danger: { borderWidth: 1, borderColor: c.moneyOut },
    pressed: { opacity: 0.8, transform: [{ scale: 0.985 }] },
    disabled: { opacity: 0.4 },
    row: { flexDirection: 'row', alignItems: 'center' },
    icon: { marginRight: spacing.sm },
    label: { ...type.bodyStrong, fontSize: 18, letterSpacing: 0.2, textAlign: 'center' },
    labelSm: { ...type.small, fontWeight: '600', letterSpacing: 0.2 },
  });
