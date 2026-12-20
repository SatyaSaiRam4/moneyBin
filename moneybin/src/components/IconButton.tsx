import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { TOUCH, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

/** A 48 dp round icon-only button. Always give an `accessibilityLabel`. */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  danger,
  testID,
}: {
  icon: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  danger?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
    >
      <Icon name={icon} size={24} color={danger ? colors.moneyOut : colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
