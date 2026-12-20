import React from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import type { IconName } from './Icon';
import { PrimaryButton } from './Premium';

interface Props {
  /** Words first: "Add a payment". ≤ 6 words. */
  label: string;
  onPress?: () => void;
  /** A drawn icon before the label (same as `icon`). */
  glyph?: IconName;
  icon?: IconName;
  /** Read out by TalkBack only (no second visible line: Premium rule "no sentences"). */
  hint?: string;
  /** primary = the one main action; secondary = quiet pill; danger = red outline. */
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Compatibility name for the one big "do this" button. It IS `PrimaryButton`
 * (56 high pill, emerald; secondary = soft pill) so every screen shares one button.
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
  return (
    <PrimaryButton
      label={label}
      onPress={onPress}
      icon={glyph ?? icon}
      variant={variant === 'secondary' ? 'soft' : variant}
      disabled={disabled}
      loading={loading}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityHint={accessibilityHint}
      testID={testID}
      style={style}
    />
  );
}
