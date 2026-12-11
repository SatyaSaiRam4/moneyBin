import { Platform, type TextStyle } from 'react-native';

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
};

export const radii = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  pill: 999,
};

export const MIN_TOUCH = 44;

const serif = Platform.select({ ios: 'Georgia', default: 'PlayfairDisplay' });

/** Typography scale. Display & amounts use serif; body uses the system sans. */
export const type = {
  display: {
    fontFamily: serif,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: 0.2,
  } as TextStyle,
  title: {
    fontFamily: serif,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: 0.2,
  } as TextStyle,
  heading: { fontFamily: serif, fontSize: 20, lineHeight: 26 } as TextStyle,
  amountHero: {
    fontFamily: serif,
    fontSize: 40,
    lineHeight: 48,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  amountLarge: {
    fontFamily: serif,
    fontSize: 28,
    lineHeight: 34,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  amount: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  body: { fontSize: 15, lineHeight: 21 } as TextStyle,
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' } as TextStyle,
  small: { fontSize: 13, lineHeight: 18 } as TextStyle,
  caption: { fontSize: 12, lineHeight: 16 } as TextStyle,
  label: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.6,
    fontWeight: '600',
    textTransform: 'uppercase',
  } as TextStyle,
  serif,
};
