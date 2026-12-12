import React from 'react';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import type { Direction } from '../api/types';
import { usePrefs } from '../state/PrefsContext';
import { type, useTheme } from '../theme';
import { formatPaise, MASK } from '../utils/money';

type Size = 'hero' | 'large' | 'md' | 'sm';

interface Props {
  paise: number;
  /** Colour + arrow by direction (never colour alone). */
  direction?: Direction | null;
  size?: Size;
  color?: string;
  /** Show ↑/↓ glyph before amount when a direction is given. */
  arrow?: boolean;
  showPlus?: boolean;
  decimals?: 'auto' | 'always' | 'never';
  style?: TextStyle;
  muted?: boolean;
  strike?: boolean;
  /** Ignore privacy mode (e.g. the keypad entry). */
  alwaysVisible?: boolean;
}

const SIZE_STYLE: Record<Size, TextStyle> = {
  hero: type.amountHero,
  large: type.amountLarge,
  md: type.amount,
  sm: { ...type.small, fontWeight: '600', fontVariant: ['tabular-nums'] },
};

export function AmountText({
  paise,
  direction,
  size = 'md',
  color,
  arrow = true,
  showPlus,
  decimals = 'auto',
  style,
  muted,
  strike,
  alwaysVisible,
}: Props) {
  const { colors } = useTheme();
  const { prefs, t } = usePrefs();
  const hidden = prefs.privacyMode && !alwaysVisible;
  const tint =
    color ??
    (muted
      ? colors.textMuted
      : direction === 'in'
      ? colors.moneyIn
      : direction === 'out'
      ? colors.moneyOut
      : colors.text);
  const glyph = direction && arrow ? (direction === 'in' ? '↓ ' : '↑ ') : '';
  const text = hidden ? MASK : formatPaise(paise, { decimals, showPlus });
  const label = hidden
    ? t('ui.amountHidden')
    : direction === 'in'
    ? t('ui.receivedAmount', { amount: formatPaise(paise) })
    : direction === 'out'
    ? t('ui.sentAmount', { amount: formatPaise(paise) })
    : formatPaise(paise);
  return (
    <Text
      style={[
        SIZE_STYLE[size],
        { color: tint },
        strike && styles.strike,
        style,
      ]}
      accessibilityLabel={label}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      maxFontSizeMultiplier={size === 'hero' || size === 'large' ? 1.4 : 2}
    >
      {glyph}
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  strike: { textDecorationLine: 'line-through' },
});
