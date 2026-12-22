/**
 * "Pearl" — the Money Bin look: clean white, one deep-emerald accent, soft grey surfaces.
 * Always use `useTheme().colors` / `useStyles`; never hard-code a colour (see DESIGN_WHITE.md).
 *
 * `gold*` / `onGold` / `hairlineGold` are the OLD names of the accent. They still exist so older
 * screens keep working, but they now simply point at the single emerald accent. New code uses
 * `accent`, `accentSoft`, `onAccent`, `accentLine`.
 */
export interface Palette {
  name: 'pearl' | 'night';
  /** Page background. */
  bg: string;
  /** Cards, sheets, list rows (sits on `bg`). */
  surface: string;
  /** Soft grey wells: inputs, chips, search bar. */
  surface2: string;
  surface3: string;
  border: string;
  borderStrong: string;
  /** Hairline between rows inside a bordered card (softer than `border`). */
  divider: string;
  /** THE accent: primary button, active tab, links, FAB. */
  accent: string;
  /** Pale tint of the accent (selected chip, soft banners). */
  accentSoft: string;
  /** Text / icon colour on top of `accent`. */
  onAccent: string;
  /** A visible hairline in the accent colour (focused field, selected card). */
  accentLine: string;
  /** @deprecated use `accentLine` */
  hairlineGold: string;
  /** @deprecated use `accent` */
  gold: string;
  /** @deprecated use `accent` */
  goldLight: string;
  /** @deprecated use `accentSoft` */
  goldMuted: string;
  /** @deprecated use `onAccent` */
  onGold: string;
  text: string;
  textMuted: string;
  textFaint: string;
  moneyIn: string;
  moneyInBg: string;
  moneyOut: string;
  moneyOutBg: string;
  warning: string;
  warningBg: string;
  info: string;
  infoBg: string;
  overlay: string;
  shadow: string;
  statusBar: 'light-content' | 'dark-content';
}

/** Light theme (default). Every text colour is ≥4.5:1 on bg, surface, surface2, surface3. */
export const pearl: Palette = {
  name: 'pearl',
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  surface2: '#F5F6F8',
  surface3: '#ECEEF2',
  border: '#DDE2E9',
  borderStrong: '#C9CFD8',
  divider: '#EAEDF1',
  accent: '#0A7458',
  accentSoft: '#E4F4EE',
  onAccent: '#FFFFFF',
  accentLine: '#0A7458',
  hairlineGold: '#BFE0D4',
  gold: '#0A7458',
  goldLight: '#0A7458',
  goldMuted: '#E4F4EE',
  onGold: '#FFFFFF',
  text: '#111827',
  textMuted: '#5B6472',
  textFaint: '#5B6472',
  moneyIn: '#0A7458',
  moneyInBg: '#E4F4EE',
  moneyOut: '#C0262D',
  moneyOutBg: '#FDECEC',
  warning: '#8A5300',
  warningBg: '#FFF3DC',
  info: '#2F5FD0',
  infoBg: '#E6EDFB',
  overlay: 'rgba(17,24,39,0.45)',
  shadow: '#101828',
  statusBar: 'dark-content',
};

/** Dark option, same layout and one accent. Every text colour is ≥4.5:1 on its surfaces. */
export const night: Palette = {
  name: 'night',
  bg: '#0E1116',
  surface: '#171B22',
  surface2: '#1F242C',
  surface3: '#2A303A',
  border: '#2E3540',
  borderStrong: '#434C59',
  divider: '#252B34',
  accent: '#3CCB9C',
  accentSoft: '#12332A',
  onAccent: '#04261C',
  accentLine: '#3CCB9C',
  hairlineGold: '#1F5A48',
  gold: '#3CCB9C',
  goldLight: '#3CCB9C',
  goldMuted: '#12332A',
  onGold: '#04261C',
  text: '#F3F4F6',
  textMuted: '#A8B0BD',
  textFaint: '#A8B0BD',
  moneyIn: '#3CCB9C',
  moneyInBg: '#12332A',
  moneyOut: '#FF8A8A',
  moneyOutBg: '#3A1A1D',
  warning: '#F0B45A',
  warningBg: '#3A2C12',
  info: '#8FB1FF',
  infoBg: '#1B2744',
  overlay: 'rgba(0,0,0,0.62)',
  shadow: '#000000',
  statusBar: 'light-content',
};
