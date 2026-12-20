/**
 * Colours that are NOT part of the light/dark palette and must stay fixed: the Google brand mark,
 * the full-screen photo viewer (always dark), and data defaults. Screens/components import these
 * instead of writing hex values (a test fails on hex colours outside `src/theme`).
 */
export const BRAND = {
  google: {
    red: '#EA4335',
    yellow: '#FBBC05',
    green: '#34A853',
    blue: '#4285F4',
    buttonBg: '#FBF8F2',
    ink: '#1F1F1F',
    border: 'rgba(0,0,0,0.12)',
    shadow: '#000000',
  },
  /** Receipt photo viewer: dark in both themes so photos stand out. */
  viewer: { bg: '#0B0B0D', text: '#F4EFE6', hint: '#C9C3B8' },
  /** Colour saved with a new category, and the swatch shown when one has none. */
  defaultCategory: '#D4B483',
  neutralSwatch: '#8E8A83',
  /** Text on a red count badge, and an error text colour that needs no palette. */
  onDanger: '#FFFFFF',
  danger: '#CC3333',
  /** A hairline that works on any background (used between compare rows). */
  softLine: 'rgba(128,128,128,0.15)',
} as const;
