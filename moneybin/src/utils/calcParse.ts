/**
 * Quick Calculator (Smart Cart): a safe, exact parser for shop maths like
 * `120 + 250 + 45 × 3 + 80` or `rice 500 + milk 30 x 2 - 10% bill -50`.
 *
 * No eval / Function: a tiny tokenizer + recursive-descent parser. Money is integer paise,
 * quantity integer milli-units (1000 = one piece); rounding is half-up via `divHalfUp`.
 *
 * Grammar (first number is ALWAYS the price, the second the quantity):
 *   expr      := item ( '+' item )* billPart*
 *   item      := word* AMOUNT [ ('×' | 'x' | '*') QTY ] [ '−' NUMBER ['%'] ]
 *   billPart  := ('bill' | 'total' | 'off') ( '−' NUMBER ['%'] )+
 * A `−` right after an item is a discount on THAT item (percent → bps, flat → paise, capped at
 * the line). Bill discounts are applied in order on the running total, never below zero.
 */
import { divHalfUp } from './cartMath';

export type CalcDiscount = { bps: number } | { paise: number };
export type CalcBillDiscount = CalcDiscount;

export interface CalcLine {
  id: string;
  name: string | null;
  unit_paise: number;
  qty_milli: number;
  discount: CalcDiscount | null;
}

export interface CalcState {
  lines: CalcLine[];
  bill: CalcBillDiscount[];
}

export interface CalcTotals {
  gross_paise: number;
  line_discount_paise: number;
  bill_discount_paise: number;
  total_paise: number;
  line_count: number;
}

export const CALC_MAX_UNIT_PAISE = 100_000_000; // ₹10 lakh per unit
export const CALC_MAX_QTY_MILLI = 1_000_000; // 1000 pieces / kg

export const EMPTY_CALC: CalcState = { lines: [], bill: [] };

// ---------------- tokenizer ----------------

export type TokenKind = 'num' | 'word' | 'plus' | 'times' | 'minus' | 'percent';

export interface Token {
  kind: TokenKind;
  text: string;
  pos: number;
}

const BILL_WORDS = new Set(['bill', 'total', 'off']);
const CURRENCY_WORDS = new Set(['rs', 'rs.', 'inr', 'rupees', 'rupee']);

const isDigit = (c: string) => c >= '0' && c <= '9';
const isSpace = (c: string) => /\s/.test(c);
/** letters of any script (anything that is not a digit, space or an operator/punctuation) */
const isWordChar = (c: string) =>
  !isDigit(c) && !isSpace(c) && !/[+\-−–×*xX%.,₹÷/()=^!<>[\]{}#$&|\\;:'"`~?@_]/.test(c);

/**
 * Split an expression into tokens. Errors are machine codes with a position, e.g. `bad_char@4`.
 * ₹ / Rs / INR are dropped; `x`/`X` standing alone is "times".
 */
export function tokenize(expr: string): { tokens: Token[]; errors: string[] } {
  const tokens: Token[] = [];
  const errors: string[] = [];
  const s = expr ?? '';
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (isSpace(c) || c === '₹') {
      i += 1;
      continue;
    }
    if (c === '+') {
      tokens.push({ kind: 'plus', text: c, pos: i });
      i += 1;
      continue;
    }
    if (c === '-' || c === '−' || c === '–') {
      tokens.push({ kind: 'minus', text: '-', pos: i });
      i += 1;
      continue;
    }
    if (c === '×' || c === '*') {
      tokens.push({ kind: 'times', text: '×', pos: i });
      i += 1;
      continue;
    }
    if (c === '%') {
      tokens.push({ kind: 'percent', text: c, pos: i });
      i += 1;
      continue;
    }
    if (isDigit(c) || (c === '.' && isDigit(s[i + 1] ?? ''))) {
      let j = i;
      while (j < s.length && (isDigit(s[j]) || s[j] === ',' || s[j] === '.')) {
        j += 1;
      }
      const text = s.slice(i, j);
      // a letter glued to a number ("1e5", "5kg") is not allowed
      if (j < s.length && (isWordChar(s[j]) || s[j] === 'x' || s[j] === 'X')) {
        const next = s[j];
        // "30x2" is fine: x followed by a digit/space
        if ((next === 'x' || next === 'X') && (isDigit(s[j + 1] ?? '') || isSpace(s[j + 1] ?? ' ') || j + 1 >= s.length)) {
          tokens.push({ kind: 'num', text, pos: i });
          i = j;
          continue;
        }
        errors.push(`bad_number@${i}`);
        while (j < s.length && !isSpace(s[j])) {
          j += 1;
        }
        i = j;
        continue;
      }
      tokens.push({ kind: 'num', text, pos: i });
      i = j;
      continue;
    }
    if (c === 'x' || c === 'X') {
      const next = s[i + 1] ?? ' ';
      if (!isWordChar(next) || isDigit(next)) {
        tokens.push({ kind: 'times', text: '×', pos: i });
        i += 1;
        continue;
      }
    }
    if (isWordChar(c) || c === 'x' || c === 'X') {
      let j = i;
      while (j < s.length && (isWordChar(s[j]) || s[j] === 'x' || s[j] === 'X')) {
        j += 1;
      }
      // allow "rs." as one currency word
      let word = s.slice(i, j);
      if (word.toLowerCase() === 'rs' && s[j] === '.') {
        j += 1;
        word += '.';
      }
      if (j < s.length && isDigit(s[j])) {
        // "rs500" → currency + number; anything else glued to digits is bad
        if (CURRENCY_WORDS.has(word.toLowerCase())) {
          i = j;
          continue;
        }
        errors.push(`bad_number@${i}`);
        while (j < s.length && !isSpace(s[j])) {
          j += 1;
        }
        i = j;
        continue;
      }
      if (!CURRENCY_WORDS.has(word.toLowerCase())) {
        tokens.push({ kind: 'word', text: word, pos: i });
      }
      i = j;
      continue;
    }
    errors.push(`bad_char@${i}`);
    i += 1;
  }
  return { tokens, errors };
}

// ---------------- number helpers ----------------

/** "1,234.5" → paise (≤ 2 decimals), else null. */
export function amountToPaise(text: string): number | null {
  const t = text.replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m || m[1].length > 9) {
    return null;
  }
  return parseInt(m[1], 10) * 100 + (m[2] ? parseInt((m[2] + '0').slice(0, 2), 10) : 0);
}

/** "1.5" → 1500 milli (≤ 3 decimals), else null. */
export function qtyToMilli(text: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(text.replace(/,/g, ''));
  if (!m || m[1].length > 7) {
    return null;
  }
  return parseInt(m[1], 10) * 1000 + (m[2] ? parseInt((m[2] + '00').slice(0, 3), 10) : 0);
}

/** "12.5" percent → 1250 bps (≤ 2 decimals, ≤ 100 %), else null. */
function percentToBps(text: string): number | null {
  const p = amountToPaise(text); // same shape: whole + 2 decimals
  return p !== null && p <= 10000 ? p : null;
}

// ---------------- parser ----------------

export function parseCalc(expr: string): { state: CalcState; errors: string[] } {
  const { tokens, errors } = tokenize(expr);
  const lines: CalcLine[] = [];
  const bill: CalcBillDiscount[] = [];
  let p = 0;
  const peek = () => tokens[p];
  const err = (code: string, t?: Token) =>
    errors.push(`${code}@${t ? t.pos : (expr ?? '').length}`);

  const parseDiscount = (): CalcDiscount | null => {
    const minus = tokens[p];
    p += 1;
    const n = peek();
    if (!n || n.kind !== 'num') {
      err('dangling_operator', minus);
      return null;
    }
    p += 1;
    if (peek()?.kind === 'percent') {
      p += 1;
      const bps = percentToBps(n.text);
      if (bps === null) {
        err('bad_percent', n);
        return null;
      }
      return { bps };
    }
    const paise = amountToPaise(n.text);
    if (paise === null || paise > CALC_MAX_UNIT_PAISE * 1000) {
      err('bad_number', n);
      return null;
    }
    return { paise };
  };

  const parseBill = () => {
    p += 1; // the keyword
    let any = false;
    while (peek()?.kind === 'minus') {
      const d = parseDiscount();
      if (d) {
        bill.push(d);
      }
      any = true;
    }
    if (!any) {
      err('dangling_operator', tokens[p - 1]);
    }
  };

  const parseItem = (): boolean => {
    const words: string[] = [];
    while (peek()?.kind === 'word' && !BILL_WORDS.has(peek().text.toLowerCase())) {
      words.push(peek().text);
      p += 1;
    }
    const n = peek();
    if (!n || n.kind !== 'num') {
      err(words.length ? 'missing_amount' : 'dangling_operator', n);
      // skip to the next '+' to keep going
      while (peek() && peek().kind !== 'plus') {
        p += 1;
      }
      return false;
    }
    p += 1;
    const unit = amountToPaise(n.text);
    if (unit === null) {
      err('bad_number', n);
    } else if (unit > CALC_MAX_UNIT_PAISE) {
      err('too_large', n);
    }
    let qty = 1000;
    if (peek()?.kind === 'times') {
      const times = peek();
      p += 1;
      const q = peek();
      if (!q || q.kind !== 'num') {
        err('dangling_operator', times);
      } else {
        p += 1;
        const m = qtyToMilli(q.text);
        if (m === null || m <= 0) {
          err('bad_qty', q);
        } else if (m > CALC_MAX_QTY_MILLI) {
          err('too_large', q);
        } else {
          qty = m;
        }
      }
    }
    let discount: CalcDiscount | null = null;
    if (peek()?.kind === 'minus') {
      discount = parseDiscount();
      if (peek()?.kind === 'minus') {
        err('double_discount', peek());
        while (peek()?.kind === 'minus') {
          parseDiscount();
        }
      }
    }
    if (unit !== null && unit <= CALC_MAX_UNIT_PAISE) {
      lines.push({
        id: `l${lines.length + 1}`,
        name: words.length ? words.join(' ') : null,
        unit_paise: unit,
        qty_milli: qty,
        discount,
      });
    }
    return true;
  };

  if (tokens.length === 0) {
    if (!errors.length && (expr ?? '').trim()) {
      err('empty');
    }
    return { state: { lines, bill }, errors };
  }

  let expectItem = true;
  while (p < tokens.length) {
    const t = peek();
    if (t.kind === 'word' && BILL_WORDS.has(t.text.toLowerCase())) {
      parseBill();
      expectItem = false;
      continue;
    }
    if (expectItem) {
      parseItem();
      expectItem = false;
      continue;
    }
    if (t.kind === 'plus') {
      p += 1;
      const n = peek();
      if (!n || n.kind === 'plus' || n.kind === 'times' || n.kind === 'percent' || n.kind === 'minus') {
        err('dangling_operator', t);
        if (!n) {
          break;
        }
      }
      expectItem = true;
      continue;
    }
    err('unexpected', t);
    p += 1;
  }
  if (expectItem && tokens.length && tokens[tokens.length - 1].kind === 'plus' && !errors.length) {
    err('dangling_operator', tokens[tokens.length - 1]);
  }
  return { state: { lines, bill }, errors };
}

// ---------------- maths ----------------

export function lineGross(line: CalcLine): number {
  return divHalfUp(line.unit_paise * line.qty_milli, 1000);
}

function discountOn(amount: number, d: CalcDiscount | null): number {
  if (!d) {
    return 0;
  }
  const raw = 'bps' in d ? divHalfUp(amount * d.bps, 10000) : d.paise;
  return Math.max(0, Math.min(raw, amount));
}

export function lineDiscount(line: CalcLine): number {
  return discountOn(lineGross(line), line.discount);
}

export function lineTotal(line: CalcLine): number {
  return lineGross(line) - lineDiscount(line);
}

export function calcTotals(state: CalcState): CalcTotals {
  let gross = 0;
  let lineDisc = 0;
  for (const l of state.lines) {
    gross += lineGross(l);
    lineDisc += lineDiscount(l);
  }
  let running = gross - lineDisc;
  let billDisc = 0;
  for (const d of state.bill) {
    const off = discountOn(running, d);
    running -= off;
    billDisc += off;
  }
  return {
    gross_paise: gross,
    line_discount_paise: lineDisc,
    bill_discount_paise: billDisc,
    total_paise: running,
    line_count: state.lines.length,
  };
}

// ---------------- editing helpers (immutable) ----------------

function nextId(state: CalcState): string {
  let max = 0;
  for (const l of state.lines) {
    const m = /^l(\d+)$/.exec(l.id);
    if (m) {
      max = Math.max(max, parseInt(m[1], 10));
    }
  }
  return `l${max + 1}`;
}

export function addLine(state: CalcState, line: Omit<CalcLine, 'id'> & { id?: string }): CalcState {
  return { ...state, lines: [...state.lines, { ...line, id: line.id ?? nextId(state) }] };
}

export function updateLine(state: CalcState, id: string, patch: Partial<Omit<CalcLine, 'id'>>): CalcState {
  return { ...state, lines: state.lines.map(l => (l.id === id ? { ...l, ...patch } : l)) };
}

export function removeLine(state: CalcState, id: string): CalcState {
  return { ...state, lines: state.lines.filter(l => l.id !== id) };
}

export function setBillDiscounts(state: CalcState, bill: CalcBillDiscount[]): CalcState {
  return { ...state, bill };
}

/** paise → "45" / "45.50" */
export function formatAmount(paise: number): string {
  const r = paise % 100;
  return r ? `${Math.floor(paise / 100)}.${String(r).padStart(2, '0')}` : String(paise / 100);
}

/** milli → "3" / "1.5" */
export function formatQtyMilli(milli: number): string {
  const frac = String(milli % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${Math.floor(milli / 1000)}${frac ? `.${frac}` : ''}`;
}

const fmtDisc = (d: CalcDiscount) =>
  'bps' in d ? `${formatAmount(d.bps)}%` : formatAmount(d.paise);

/** State → expression that parses back to the same state (names must be plain words). */
export function formatCalc(state: CalcState): string {
  const items = state.lines.map(l => {
    let s = l.name ? `${l.name} ` : '';
    s += formatAmount(l.unit_paise);
    if (l.qty_milli !== 1000) {
      s += ` × ${formatQtyMilli(l.qty_milli)}`;
    }
    if (l.discount) {
      s += ` - ${fmtDisc(l.discount)}`;
    }
    return s;
  });
  let out = items.join(' + ');
  if (state.bill.length) {
    out += ` bill ${state.bill.map(d => `- ${fmtDisc(d)}`).join(' ')}`;
  }
  return out;
}

export interface CalcCartItem {
  name: string;
  unit: 'pc' | 'kg';
  qty_milli: number;
  unit_price_paise: number;
  discount_paise: number | null;
  discount_bps: number | null;
  price_source: 'manual';
}

/** Turn calculator lines into Smart Cart items (bill discounts stay with the cart, not the items). */
export function calcToCartItems(state: CalcState): CalcCartItem[] {
  return state.lines.map(l => ({
    name: l.name ?? '',
    unit: l.qty_milli % 1000 === 0 ? 'pc' : 'kg',
    qty_milli: l.qty_milli,
    unit_price_paise: l.unit_paise,
    discount_paise: l.discount && 'paise' in l.discount ? Math.min(l.discount.paise, lineGross(l)) : null,
    discount_bps: l.discount && 'bps' in l.discount ? l.discount.bps : null,
    price_source: 'manual',
  }));
}

// ---------------- keypad ----------------

export type KeypadKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00'
  | '.' | '+' | '×' | '−' | '%' | 'back' | 'clear' | 'enter';

export type KeypadField = 'amount' | 'qty' | 'discount';

export interface KeypadState {
  calc: CalcState;
  /** digits being typed for `field` */
  buffer: string;
  field: KeypadField;
  draft: { unit_paise: number | null; qty_milli: number; discount: CalcDiscount | null };
  /** last problem (machine code) or null */
  error: string | null;
}

export const EMPTY_KEYPAD: KeypadState = {
  calc: EMPTY_CALC,
  buffer: '',
  field: 'amount',
  draft: { unit_paise: null, qty_milli: 1000, discount: null },
  error: null,
};

const maxDecimals = (f: KeypadField) => (f === 'qty' ? 3 : 2);

/** Commit the buffer into the draft field; returns null when the value is invalid. */
function commitBuffer(ks: KeypadState, asPercent = false): KeypadState | null {
  if (!ks.buffer) {
    return ks;
  }
  const d = { ...ks.draft };
  if (ks.field === 'amount') {
    const v = amountToPaise(ks.buffer);
    if (v === null || v > CALC_MAX_UNIT_PAISE) {
      return null;
    }
    d.unit_paise = v;
  } else if (ks.field === 'qty') {
    const v = qtyToMilli(ks.buffer);
    if (v === null || v <= 0 || v > CALC_MAX_QTY_MILLI) {
      return null;
    }
    d.qty_milli = v;
  } else if (asPercent) {
    const v = percentToBps(ks.buffer);
    if (v === null) {
      return null;
    }
    d.discount = { bps: v };
  } else {
    const v = amountToPaise(ks.buffer);
    if (v === null) {
      return null;
    }
    d.discount = { paise: v };
  }
  return { ...ks, draft: d, buffer: '', error: null };
}

function pushDraft(ks: KeypadState): KeypadState {
  if (ks.draft.unit_paise === null) {
    return { ...ks, field: 'amount', buffer: '' };
  }
  const calc = addLine(ks.calc, {
    name: null,
    unit_paise: ks.draft.unit_paise,
    qty_milli: ks.draft.qty_milli,
    discount: ks.draft.discount,
  });
  return { ...EMPTY_KEYPAD, calc };
}

/** Pure keypad reducer: digits build a number; × = quantity, − = discount on this item, % = percent. */
export function calcKeypad(ks: KeypadState, key: KeypadKey): KeypadState {
  if (/^\d+$/.test(key)) {
    const next = ks.buffer + key;
    const [i, f = ''] = next.split('.');
    if (f.length > maxDecimals(ks.field) || i.replace(/^0+/, '').length > 7) {
      return { ...ks, error: 'too_long' };
    }
    return { ...ks, buffer: next === '00' ? '0' : next, error: null };
  }
  switch (key) {
    case '.':
      if (ks.buffer.includes('.')) {
        return ks;
      }
      return { ...ks, buffer: (ks.buffer || '0') + '.', error: null };
    case '×': {
      if (ks.field !== 'amount') {
        return { ...ks, error: 'bad_order' };
      }
      const c = commitBuffer(ks);
      if (!c) {
        return { ...ks, error: 'bad_number' };
      }
      if (c.draft.unit_paise === null) {
        return { ...ks, error: 'need_amount' };
      }
      return { ...c, field: 'qty' };
    }
    case '−': {
      if (ks.field === 'discount') {
        return ks;
      }
      const c = commitBuffer(ks);
      if (!c) {
        return { ...ks, error: 'bad_number' };
      }
      if (c.draft.unit_paise === null) {
        return { ...ks, error: 'need_amount' };
      }
      return { ...c, field: 'discount' };
    }
    case '%': {
      if (ks.field !== 'discount' || !ks.buffer) {
        return { ...ks, error: 'percent_needs_minus' };
      }
      const c = commitBuffer(ks, true);
      return c ? pushDraft(c) : { ...ks, error: 'bad_percent' };
    }
    case '+':
    case 'enter': {
      const c = commitBuffer(ks);
      if (!c) {
        return { ...ks, error: 'bad_number' };
      }
      return pushDraft(c);
    }
    case 'back': {
      if (ks.buffer) {
        return { ...ks, buffer: ks.buffer.slice(0, -1), error: null };
      }
      if (ks.field === 'discount') {
        return { ...ks, field: ks.draft.qty_milli !== 1000 ? 'qty' : 'amount', draft: { ...ks.draft, discount: null }, buffer: ks.draft.qty_milli !== 1000 ? formatQtyMilli(ks.draft.qty_milli) : ks.draft.unit_paise !== null ? formatAmount(ks.draft.unit_paise) : '' };
      }
      if (ks.field === 'qty') {
        return {
          ...ks,
          field: 'amount',
          draft: { ...ks.draft, unit_paise: null, qty_milli: 1000 },
          buffer: ks.draft.unit_paise !== null ? formatAmount(ks.draft.unit_paise) : '',
        };
      }
      return ks;
    }
    case 'clear':
      return { ...EMPTY_KEYPAD, calc: ks.calc };
  }
  return ks;
}

/** The line being typed (or null), so the UI can show the running total live. */
export function keypadDraftLine(ks: KeypadState): CalcLine | null {
  const c = commitBuffer(ks, false) ?? ks;
  if (c.draft.unit_paise === null) {
    return null;
  }
  return {
    id: 'draft',
    name: null,
    unit_paise: c.draft.unit_paise,
    qty_milli: c.draft.qty_milli,
    discount: c.draft.discount,
  };
}

/** Running total including the line being typed. */
export function keypadTotal(ks: KeypadState): CalcTotals {
  const d = keypadDraftLine(ks);
  return calcTotals(d ? { ...ks.calc, lines: [...ks.calc.lines, d] } : ks.calc);
}

// ---------------- undo ----------------

export const UNDO_LIMIT = 50;

export function pushUndo<T>(history: T[], snapshot: T, limit = UNDO_LIMIT): T[] {
  const next = [...history, snapshot];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function undo<T>(history: T[]): { state: T | undefined; history: T[] } {
  if (!history.length) {
    return { state: undefined, history };
  }
  return { state: history[history.length - 1], history: history.slice(0, -1) };
}
