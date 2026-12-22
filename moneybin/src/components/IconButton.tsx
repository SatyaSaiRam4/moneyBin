import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ICON_BTN, useTheme } from '../theme';
import { Icon, type IconName } from './Icon';

/** A 40 dp round bordered icon-only button (48 dp touch area). Always give an `accessibilityLabel`. */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  danger,
  testID,
  accessibilityRole = 'button',
  accessibilityState,
}: {
  icon: IconName;
  onPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  danger?: boolean;
  testID?: string;
  /** 'switch' for an on/off button (pass `accessibilityState.checked`). */
  accessibilityRole?: 'button' | 'switch';
  accessibilityState?: { checked?: boolean; disabled?: boolean };
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [
        styles.btn,
        { borderColor: colors.border, backgroundColor: colors.surface },
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} size={20} color={danger ? colors.moneyOut : colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: ICON_BTN,
    height: ICON_BTN,
    borderRadius: ICON_BTN / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
