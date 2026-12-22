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
  /** Cards: 16 dp (final polish v6). */
  xl: 16,
  /** Same as `xl`: every bordered card / list card. */
  card: 16,
  /** Icon tile (40×40): 12 dp. */
  tile: 12,
  pill: 999,
};

/** Shadow: ONLY for the FAB and bottom sheets. Cards have none (hairline border instead). */
export const softShadow = {
  shadowOpacity: 0.06,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
} as const;

/** Height of one list row (design system v4): 64, compact 52. */
export const ROW_HEIGHT = 60;
export const ROW_HEIGHT_COMPACT = 52;
/** Icon tile inside a row: 40×40, radius `radii.tile`, filled with `accentSoft`. */
export const TILE = 40;
/** Screen side padding and the gap between sections (design system v4). */
export const SCREEN_PAD = 16;
export const SECTION_GAP = 16;
/** Smallest touch target (TalkBack minimum 48 dp). */
export const TOUCH = 48;
/** Card inner padding, label→card gap, card border width (final polish v6). */
export const CARD_PAD = 14;
export const LABEL_GAP = 8;
export const CARD_BORDER = 1;
/** Icon tile in a row (36, glyph 20) and in a hero (44, glyph 24). */
export const TILE_ROW = 36;
export const TILE_HERO = 44;
/** Round bordered icon button. */
export const ICON_BTN = 40;
/** Chip / filter height. */
export const CHIP_HEIGHT = 36;
/** Primary button height (pill). */
export const BUTTON_HEIGHT = 56;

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
  /** Display 34/40 semibold: the hero amount. */
  display: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  /** Title 22/28 semibold: the screen title (same on every screen). */
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
  } as TextStyle,
  /** Section label 13: small, muted, letter-spaced, above each card. */
  section: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  } as TextStyle,
  /** Row title 16 / row sub 13. */
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' } as TextStyle,
  rowSub: { fontSize: 13, lineHeight: 18 } as TextStyle,
  /** Amount in a row: 16 semibold, tabular. */
  rowAmount: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  /** Heading 20/26 semibold: a section. */
  heading: {
    fontSize: 20,
    lineHeight: 26,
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
  /** Body 17/24 regular. */
  body: { fontSize: 17, lineHeight: 24 } as TextStyle,
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: '600' } as TextStyle,
  /** Label inside a big action button / tile. */
  button: { fontSize: 19, lineHeight: 26, fontWeight: '700' } as TextStyle,
  small: { fontSize: 16, lineHeight: 22 } as TextStyle,
  /** Caption 13/18 regular muted: use sparingly, never smaller. */
  caption: { fontSize: 13, lineHeight: 18 } as TextStyle,
  /** Section / field label. Sentence case (no ALL CAPS — harder to read). */
  label: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
  } as TextStyle,
  serif,
};
