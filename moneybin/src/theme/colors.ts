export interface Palette {
  name: 'noir' | 'ivory';
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  border: string;
  borderStrong: string;
  hairlineGold: string;
  gold: string;
  goldLight: string;
  goldMuted: string;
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
  overlay: string;
  shadow: string;
  statusBar: 'light-content' | 'dark-content';
}

/** "Noir & Champagne" — default dark theme. Every text colour meets WCAG AA (≥4.5:1) on all surfaces. */
export const noir: Palette = {
  name: 'noir',
  bg: '#0B0B0D',
  surface: '#141417',
  surface2: '#1C1C21',
  surface3: '#25252B',
  border: 'rgba(255,255,255,0.06)',
  borderStrong: 'rgba(255,255,255,0.12)',
  hairlineGold: 'rgba(212,180,131,0.28)',
  gold: '#D4B483',
  goldLight: '#E8D3A9',
  goldMuted: 'rgba(212,180,131,0.14)',
  onGold: '#0B0B0D',
  text: '#F4EFE6',
  textMuted: '#B5AFA5', // 7.8–9:1 on noir surfaces (was #8E8A83)
  textFaint: '#A29C92', // ≥5.5:1 on every noir surface (was #77736C)
  moneyIn: '#7FC8A9',
  moneyInBg: 'rgba(127,200,169,0.12)',
  moneyOut: '#E58F8F',
  moneyOutBg: 'rgba(229,143,143,0.12)',
  warning: '#E3B26B',
  warningBg: 'rgba(227,178,107,0.14)',
  overlay: 'rgba(0,0,0,0.62)',
  shadow: '#000000',
  statusBar: 'light-content',
};

/** "Ivory" — light theme. Every text colour meets WCAG AA (≥4.5:1) on bg, surface, surface2 and surface3. */
export const ivory: Palette = {
  name: 'ivory',
  bg: '#F7F4EE',
  surface: '#FFFDF9',
  surface2: '#F0EBE2',
  surface3: '#E6DFD3',
  border: 'rgba(26,24,20,0.08)',
  borderStrong: 'rgba(26,24,20,0.16)',
  hairlineGold: 'rgba(133,101,47,0.38)',
  gold: '#76561F', // ≥5:1 on every ivory surface
  goldLight: '#7A5A24', // used as text: ≥4.7:1 (was #B8925A, 2.6:1)
  goldMuted: 'rgba(133,101,47,0.12)',
  onGold: '#FFFDF9',
  text: '#1A1814',
  textMuted: '#55514A', // ≥5.9:1 on every ivory surface
  textFaint: '#5C574F', // ≥5.4:1
  moneyIn: '#1E6646',
  moneyInBg: 'rgba(46,138,100,0.10)',
  moneyOut: '#983A36',
  moneyOutBg: 'rgba(185,80,77,0.10)',
  warning: '#7A4E08',
  warningBg: 'rgba(168,109,18,0.12)',
  overlay: 'rgba(26,24,20,0.45)',
  shadow: '#3A2E1C',
  statusBar: 'dark-content',
};
