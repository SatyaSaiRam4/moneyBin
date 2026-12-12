/**
 * Scanned-code handling for Smart Cart. Mirrors Backend/app/services/barcodes.py (GTIN rules) and
 * android/.../scan/ScanLogic.kt (check digits, UPC-E).
 *
 * Safety: QR contents are only CLASSIFIED and shown. MoneyTrack never opens a scanned URL and never
 * executes a payment QR (`upi://pay`): the user sees "Payment QR — not executed by MoneyTrack".
 */

export type BarcodeFormat =
  | 'ean_13'
  | 'ean_8'
  | 'upc_a'
  | 'upc_e'
  | 'code_128'
  | 'qr'
  | 'unknown';

const DIGITS = /^[0-9]+$/;

/** GS1 mod-10 check digit for 8/12/13/14-digit codes. */
export function checkDigitOk(code: string): boolean {
  if (!DIGITS.test(code ?? '') || ![8, 12, 13, 14].includes(code.length)) {
    return false;
  }
  const body = code.slice(0, -1);
  const check = Number(code[code.length - 1]);
  let total = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    total += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (total % 10)) % 10 === check;
}

/** 8-digit UPC-E → 12-digit UPC-A (null when it isn't a valid UPC-E). */
export function expandUpcE(code: string): string | null {
  if (!DIGITS.test(code ?? '') || code.length !== 8 || !'01'.includes(code[0])) {
    return null;
  }
  const ns = code[0];
  const d = code.slice(1, 7);
  const check = code[7];
  const last = d[5];
  let body: string;
  if ('012'.includes(last)) {
    body = d.slice(0, 2) + last + '0000' + d.slice(2, 5);
  } else if (last === '3') {
    body = d.slice(0, 3) + '00000' + d.slice(3, 5);
  } else if (last === '4') {
    body = d.slice(0, 4) + '00000' + d[4];
  } else {
    body = d.slice(0, 5) + '0000' + last;
  }
  const upca = ns + body + check;
  return checkDigitOk(upca) ? upca : null;
}

/** Product key for a retail code (GTIN-13 / EAN-8), or null if it isn't a valid product barcode. */
export function normalizeGtin(
  raw: string,
  format?: BarcodeFormat | null,
): string | null {
  const code = (raw ?? '').trim().replace(/ /g, '');
  if (!DIGITS.test(code)) {
    return null;
  }
  switch (code.length) {
    case 8: {
      if (format === 'upc_e') {
        const a = expandUpcE(code);
        return a ? '0' + a : null;
      }
      if (checkDigitOk(code)) {
        return code;
      }
      if (!format) {
        const a = expandUpcE(code);
        return a ? '0' + a : null;
      }
      return null;
    }
    case 12:
      return checkDigitOk(code) ? '0' + code : null;
    case 13:
      return checkDigitOk(code) ? code : null;
    case 14:
      if (!checkDigitOk(code)) {
        return null;
      }
      return code[0] === '0' ? code.slice(1) : code;
    default:
      return null;
  }
}

export type ScanKind =
  | { kind: 'product'; gtin: string; raw: string; format: BarcodeFormat }
  | {
      kind: 'upi';
      raw: string;
      payeeName: string | null;
      payeeVpa: string | null;
    }
  | { kind: 'url'; raw: string; host: string | null }
  | { kind: 'code'; raw: string; format: BarcodeFormat }
  | { kind: 'text'; raw: string }
  | { kind: 'invalid'; raw: string; reason: 'checksum' | 'empty' };

function queryParam(query: string, name: string): string | null {
  for (const part of query.split('&')) {
    const eq = part.indexOf('=');
    const k = (eq < 0 ? part : part.slice(0, eq)).toLowerCase();
    if (k === name) {
      const v = eq < 0 ? '' : part.slice(eq + 1).replace(/\+/g, ' ');
      try {
        return decodeURIComponent(v).trim() || null;
      } catch {
        return v.trim() || null;
      }
    }
  }
  return null;
}

const clip = (s: string | null, n: number) =>
  // eslint-disable-next-line no-control-regex
  s === null ? null : s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);

/**
 * What a scanned value is. Retail barcodes become products only with a valid check digit; QR text is
 * classified (UPI payment, web link, plain text) for DISPLAY ONLY — nothing is opened or paid.
 */
export function classifyScan(
  rawValue: string,
  format: BarcodeFormat = 'unknown',
): ScanKind {
  const raw = (rawValue ?? '').trim();
  if (!raw) {
    return { kind: 'invalid', raw, reason: 'empty' };
  }
  const retail = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].includes(format);
  if (retail || (format !== 'qr' && DIGITS.test(raw) && [8, 12, 13, 14].includes(raw.length))) {
    const gtin = normalizeGtin(raw, retail ? format : null);
    if (gtin) {
      return { kind: 'product', gtin, raw, format };
    }
    if (retail) {
      return { kind: 'invalid', raw, reason: 'checksum' };
    }
  }
  if (/^upi:\/\//i.test(raw)) {
    const q = raw.includes('?') ? raw.slice(raw.indexOf('?') + 1) : '';
    return {
      kind: 'upi',
      raw,
      payeeName: clip(queryParam(q, 'pn'), 100),
      payeeVpa: clip(queryParam(q, 'pa'), 100),
    };
  }
  const url = /^(https?):\/\/([^/?#:\s]+)/i.exec(raw);
  if (url) {
    return { kind: 'url', raw, host: url[2].toLowerCase() };
  }
  if (format === 'qr') {
    return { kind: 'text', raw };
  }
  return { kind: 'code', raw, format };
}

/**
 * Accidental-duplicate guard: the same code within `windowMs` (default 3 s) of its last scan is
 * ignored (the camera saw it twice). A later rescan is a deliberate one — the UI then asks
 * "add another (qty + 1) or a separate line?".
 */
export class ScanGate {
  private last = new Map<string, number>();

  constructor(private windowMs = 3000, private now: () => number = Date.now) {}

  /** 'ignore' (accidental repeat) or 'accept'; records the scan time either way. */
  check(code: string): 'ignore' | 'accept' {
    const t = this.now();
    const prev = this.last.get(code);
    this.last.set(code, t);
    if (this.last.size > 500) {
      const cutoff = t - this.windowMs;
      this.last.forEach((v, k) => {
        if (v < cutoff) {
          this.last.delete(k);
        }
      });
    }
    return prev !== undefined && t - prev < this.windowMs ? 'ignore' : 'accept';
  }

  reset(): void {
    this.last.clear();
  }
}
