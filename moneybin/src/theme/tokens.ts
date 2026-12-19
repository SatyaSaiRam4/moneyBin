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
  md: 12,
  lg: 16,
  /** Cards: 16 dp. */
  xl: 16,
  pill: 999,
};

/** Very soft card shadow (use with the palette's `shadow` colour). */
export const softShadow = {
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
} as const;

/** Height of one list row (circular avatar + two lines). */
export const ROW_HEIGHT = 64;

/**
 * Smallest touch target (dp). Simple-UI rule: every tappable thing is at least 56 dp tall/wide so
 * older hands hit it first time. Use BIG_TOUCH for the one main action on a screen.
 */
export const MIN_TOUCH = 56;
export const BIG_TOUCH = 64;
/** Height of the bottom tab bar, not counting the phone's safe-area inset. */
export const TAB_BAR_HEIGHT = 64;

/**
 * Clean system sans-serif (no decorative serif). `type.serif` is kept as a name so older code
 * still compiles, but it is now just the medium-weight system font.
 */
const serif = Platform.select({ ios: 'System', default: 'sans-serif-medium' });

/**
 * Typography scale (Simple UI). Body text is 17 sp; nothing a user must read is below 15 sp.
 * Display & amounts use serif; body uses the system sans. Never fix a height around text —
 * use minHeight so text can grow with the phone's font size setting.
 */
export const type = {
  display: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
  } as TextStyle,
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  } as TextStyle,
  heading: {
    fontSize: 20,
    lineHeight: 27,
    fontWeight: '600',
  } as TextStyle,
  amountHero: {
    fontSize: 38,
    lineHeight: 46,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  amountLarge: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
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
    fontWeight: '600',
  } as TextStyle,
  serif,
};
