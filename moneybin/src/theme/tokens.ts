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

/**
 * Smallest touch target (dp). Simple-UI rule: every tappable thing is at least 56 dp tall/wide so
 * older hands hit it first time. Use BIG_TOUCH for the one main action on a screen.
 */
export const MIN_TOUCH = 56;
export const BIG_TOUCH = 64;

const serif = Platform.select({ ios: 'Georgia', default: 'PlayfairDisplay' });

/**
 * Typography scale (Simple UI). Body text is 17 sp; nothing a user must read is below 15 sp.
 * Display & amounts use serif; body uses the system sans. Never fix a height around text —
 * use minHeight so text can grow with the phone's font size setting.
 */
export const type = {
  display: {
    fontFamily: serif,
    fontSize: 34,
    lineHeight: 42,
    letterSpacing: 0.2,
  } as TextStyle,
  title: {
    fontFamily: serif,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: 0.2,
  } as TextStyle,
  heading: { fontFamily: serif, fontSize: 22, lineHeight: 29 } as TextStyle,
  amountHero: {
    fontFamily: serif,
    fontSize: 42,
    lineHeight: 52,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  amountLarge: {
    fontFamily: serif,
    fontSize: 30,
    lineHeight: 38,
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  amount: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  /** A plain one-line sentence that explains a screen or a number. */
  lead: { fontSize: 18, lineHeight: 26 } as TextStyle,
  body: { fontSize: 17, lineHeight: 25 } as TextStyle,
  bodyStrong: { fontSize: 17, lineHeight: 25, fontWeight: '600' } as TextStyle,
  /** Label inside a big action button / tile. */
  button: { fontSize: 19, lineHeight: 26, fontWeight: '700' } as TextStyle,
  small: { fontSize: 16, lineHeight: 22 } as TextStyle,
  caption: { fontSize: 15, lineHeight: 21 } as TextStyle,
  /** Section / field label. Sentence case (no ALL CAPS — harder to read). */
  label: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.2,
    fontWeight: '600',
  } as TextStyle,
  serif,
};
