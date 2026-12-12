/**
 * On-device receipt OCR (Kotlin ReceiptOcrModule, Google ML Kit). The text never leaves the phone;
 * src/utils/receiptParse.ts turns it into amount / date / merchant / items.
 */
import { NativeModules, Platform } from 'react-native';

export type OcrLine = {
  text: string;
  top: number;
  left: number;
  bottom: number;
  right: number;
};
export type OcrResult = {
  text: string;
  width: number;
  height: number;
  blocks: { text: string; lines: OcrLine[] }[];
};

type NativeOcr = {
  isAvailable(): Promise<boolean>;
  recognize(uri: string, options: { devanagari?: boolean }): Promise<OcrResult>;
};

const native: NativeOcr | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.ReceiptOcrModule as NativeOcr | undefined)
    : undefined;

/** Rebuild reading order: lines sorted top-to-bottom, lines on the same row joined left-to-right. */
export function linesInReadingOrder(r: OcrResult): string[] {
  const lines = r.blocks.flatMap(b => b.lines).filter(l => l.text.trim());
  if (!lines.length) {
    return r.text ? r.text.split('\n') : [];
  }
  lines.sort((a, b) => a.top - b.top || a.left - b.left);
  const rows: OcrLine[][] = [];
  for (const l of lines) {
    const h = Math.max(1, l.bottom - l.top);
    const row = rows[rows.length - 1];
    const ref = row?.[0];
    if (ref && Math.abs((l.top + l.bottom) / 2 - (ref.top + ref.bottom) / 2) < h * 0.5) {
      row.push(l);
    } else {
      rows.push([l]);
    }
  }
  return rows.map(row =>
    row
      .sort((a, b) => a.left - b.left)
      .map(l => l.text.trim())
      .join('   '),
  );
}

export const receiptOcr = {
  isSupported(): boolean {
    return !!native;
  },
  /** Plain text of the receipt in reading order, or null when OCR isn't available. */
  async readText(uri: string, devanagari = false): Promise<string | null> {
    if (!native) {
      return null;
    }
    const r = await native.recognize(uri, { devanagari });
    return linesInReadingOrder(r).join('\n');
  },
};
