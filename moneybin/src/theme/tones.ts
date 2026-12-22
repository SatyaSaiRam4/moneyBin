import type { Palette } from './colors';

/**
 * Rich tones for icon tiles and tags (design v6). Each tone has a meaning:
 * in = money you got · out/danger = money you paid · warn = needs attention · info = facts ·
 * violet = people / PhonePe · teal = Maya / email · rose = receipts · slate = banks / settings ·
 * gold = highlights · accent = the app's own emerald.
 */
export type ToneName =
  | 'accent'
  | 'in'
  | 'out'
  | 'danger'
  | 'warn'
  | 'info'
  | 'violet'
  | 'teal'
  | 'rose'
  | 'slate'
  | 'gold'
  | 'neutral';

export interface ToneColors {
  /** Glyph / text colour. */
  fg: string;
  /** Tile surface (upper layer). */
  bg: string;
  /** Slightly deeper lower layer: gives the tile a soft 3D look. */
  deep: string;
  /** 1 px inner border. */
  line: string;
  /** Soft glossy highlight on the top of the tile. */
  hi: string;
}

type Row = [fg: string, bg: string, deep: string, line: string];

const LIGHT: Record<Exclude<ToneName, 'danger'>, Row> = {
  accent: ['#0A7458', '#E4F4EE', '#CDEBDF', '#BFE0D4'],
  in: ['#15803D', '#E3F6EA', '#C9EED8', '#B4E3C8'],
  out: ['#C0262D', '#FDECEC', '#F9D3D5', '#F4BFC2'],
  warn: ['#9A5B00', '#FFF1D6', '#FDE0AB', '#F5D08C'],
  info: ['#2F5FD0', '#E6EDFB', '#CFDCF6', '#BBCCF1'],
  violet: ['#6D3FD0', '#EFE9FC', '#DCD0F7', '#CBBBF1'],
  teal: ['#0E7C86', '#DFF4F5', '#C3E8EA', '#ADDDE0'],
  rose: ['#C2306B', '#FCE7F0', '#F8CDE0', '#F2B8D1'],
  slate: ['#475569', '#EEF1F5', '#DCE1E9', '#CBD2DD'],
  gold: ['#8A6410', '#FBF1D3', '#F4E0A2', '#EBD189'],
  neutral: ['#5B6472', '#F1F3F6', '#E2E6EC', '#D3D8E0'],
};

const DARK: Record<Exclude<ToneName, 'danger'>, Row> = {
  accent: ['#3CCB9C', '#12332A', '#0D2720', '#1F5A48'],
  in: ['#4ADE80', '#10321E', '#0B2616', '#1F5A3A'],
  out: ['#FF8A8A', '#3A1A1D', '#2D1316', '#5A2A2E'],
  warn: ['#F0B45A', '#3A2C12', '#2C210D', '#5A4520'],
  info: ['#8FB1FF', '#1B2744', '#131C34', '#2E416F'],
  violet: ['#B79CFF', '#2A1F4A', '#201737', '#46367A'],
  teal: ['#5EDAE3', '#0F3438', '#0A2629', '#1F5A60'],
  rose: ['#FF8DB8', '#401B2E', '#311423', '#6A2E4C'],
  slate: ['#B4BECE', '#262C35', '#1C2128', '#3A424E'],
  gold: ['#F2CC6B', '#3A3012', '#2C240D', '#5A4A1E'],
  neutral: ['#A8B0BD', '#222830', '#191D23', '#343C47'],
};

export function toneColors(c: Palette, tone: ToneName = 'accent'): ToneColors {
  const dark = c.name === 'night';
  const key = tone === 'danger' ? 'out' : tone;
  const row = (dark ? DARK : LIGHT)[key];
  return {
    fg: row[0],
    bg: row[1],
    deep: row[2],
    line: row[3],
    hi: dark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.6)',
  };
}

/** `#rrggbb` + alpha (0..1) -> `rgba(...)`. Other formats are returned unchanged. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-fA-F]{6})$/.exec(color);
  if (!m) {
    return color;
  }
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** The tone of each payment source tag (Bank / PhonePe / Paytm / GPay / Email / Receipt / SMS …). */
export const SOURCE_TONES: Record<string, ToneName> = {
  bank: 'slate',
  phonepe: 'violet',
  paytm: 'info',
  gpay: 'gold',
  email: 'teal',
  receipt: 'rose',
  sms: 'slate',
  cash: 'in',
  manual: 'neutral',
  other: 'neutral',
};

const ICON_TONES: Record<string, ToneName> = {
  bank: 'slate', store: 'slate', settings: 'slate', lock: 'slate', unlock: 'slate',
  shield: 'slate', key: 'slate', folder: 'slate', file: 'slate', note: 'slate', link: 'slate',
  people: 'violet', group: 'violet', contact: 'violet', user: 'violet', profile: 'violet',
  merge: 'violet', language: 'violet', palette: 'violet',
  wallet: 'gold', plan: 'gold', reports: 'gold', chart: 'gold', goal: 'gold', calculator: 'gold',
  scissors: 'gold', sparkle: 'gold', tag: 'gold', flag: 'gold',
  receipt: 'rose', camera: 'rose', image: 'rose', health: 'rose',
  arrowIn: 'in', arrowDown: 'in', cash: 'in', plus: 'in', check: 'in', checkCircle: 'in',
  arrowOut: 'out', arrowUp: 'out', trash: 'out', logout: 'out',
  alert: 'warn', bell: 'warn', bolt: 'warn', repeat: 'warn', refresh: 'warn', undo: 'warn',
  maya: 'teal', mic: 'teal', voice: 'teal', chat: 'teal', mail: 'teal', sms: 'teal',
  speaker: 'teal', send: 'teal', share: 'teal',
  calendar: 'info', clock: 'info', phone: 'info', help: 'info', info: 'info', search: 'info',
  download: 'info', upload: 'info', filter: 'info', list: 'info', swap: 'info', inbox: 'info',
  home: 'accent', eye: 'accent', eyeOff: 'accent', edit: 'accent',
  moon: 'violet', sun: 'gold', pause: 'slate', play: 'in', stop: 'out',
};

/** The tone an icon gets when the caller does not choose one: colours follow meaning. */
export function toneForIcon(name: string | undefined): ToneName {
  return (name && ICON_TONES[name]) || 'accent';
}
