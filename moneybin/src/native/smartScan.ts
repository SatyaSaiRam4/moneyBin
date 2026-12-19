/**
 * Smart Cart scanner (Kotlin SmartScanModule + ScannerActivity: CameraX + ML Kit barcode, MRP photo).
 *
 * - Barcode mode returns one stable code (EAN-13/8, UPC-A/E, Code 128, QR) per launch.
 * - MRP mode returns a photo; the EXISTING on-device receipt OCR reads it and src/utils/mrpParse.ts
 *   extracts the MRP / shelf price (null when unsure — never a guess).
 * - Needs the CAMERA permission (asked here with a rationale). If it's refused, or there's no camera,
 *   callers fall back to `fromPhoto` (photo picker → barcode detection / OCR on the still image).
 * - Degrades gracefully without the native module (iOS, jest): `isSupported()` is false.
 * - Batch mode (`scanBatch`): the camera stays open and keeps scanning; each new code (a pack held in
 *   view is added once — Kotlin `BatchDebouncer`) and each "price / offer label" read goes into an
 *   on-camera tray, and "Done" returns the whole batch. Label text is parsed here with `parseMrp` and
 *   `parseOffer`. A barcode never carries the store price: prices come only from labels the user checks.
 * Scanned values are only returned; nothing here opens a URL or acts on a payment QR.
 */
import { NativeModules, PermissionsAndroid, Platform } from 'react-native';
import type { BarcodeFormat } from '../utils/barcode';
import { parseMrp, type MrpReading } from '../utils/mrpParse';
import { parseOffer, type OfferReading } from '../utils/offerParse';
import { externalActivity } from './externalActivity';
import { mediaCapture } from './mediaCapture';
import { receiptOcr } from './receiptOcr';

export type ScanMode = 'barcode' | 'mrp';

export interface ScannedCode {
  kind: 'barcode';
  value: string;
  format: BarcodeFormat;
  checksumValid: boolean;
}

export interface ScannedPhoto {
  kind: 'photo';
  mode: 'mrp';
  uri: string;
  width: number;
  height: number;
}

export type ScanResult = ScannedCode | ScannedPhoto;

export interface ScanLabels {
  title: string;
  barcode: string;
  mrp: string;
  hintBarcode: string;
  hintMrp: string;
  capture: string;
  torch: string;
  close: string;
  permissionDenied: string;
}

/** Words on the continuous scanner. `done` may contain `{n}` (number scanned). */
export interface BatchScanLabels {
  titleBatch: string;
  hintBatch: string;
  cancel: string;
  /** e.g. "Done ({n})" — `{n}` is filled in on the camera screen */
  done: string;
  readLabel: string;
  readingLabel: string;
  labelAdded: string;
  labelFailed: string;
  remove: string;
  oneMore: string;
  emptyTray: string;
  /** e.g. "Added {code}" */
  added: string;
  torch: string;
  permissionDenied: string;
}

export type BatchEntry =
  | {
      kind: 'barcode';
      value: string;
      format: BarcodeFormat;
      checksumValid: boolean;
      /** how many packs of this code were picked up */
      count: number;
    }
  | {
      kind: 'label';
      /** raw on-device OCR text of a shelf / price / offer label */
      text: string;
      mrp: MrpReading;
      offer: OfferReading | null;
    };

/** Native tray rows before JS parsing. */
export type RawBatchEntry =
  | { kind: 'barcode'; value: string; format: BarcodeFormat; checksumValid: boolean; count?: number }
  | { kind: 'label'; text: string };

/** Turn one label's OCR text into readings (never a guess: null fields when unsure). */
export function readLabel(text: string): Extract<BatchEntry, { kind: 'label' }> {
  let offer: OfferReading | null = null;
  try {
    offer = parseOffer(text);
  } catch {
    offer = null;
  }
  return { kind: 'label', text, mrp: parseMrp(text), offer };
}

/**
 * Fold the tray: the same barcode (value + format) becomes one entry with summed counts (first
 * position kept); labels are parsed; malformed rows are dropped.
 */
export function mergeBatch(entries: RawBatchEntry[]): BatchEntry[] {
  const out: BatchEntry[] = [];
  const byCode = new Map<string, number>();
  for (const e of entries) {
    if (!e || typeof e !== 'object') {
      continue;
    }
    if (e.kind === 'barcode') {
      if (typeof e.value !== 'string' || !e.value) {
        continue;
      }
      const n =
        typeof e.count === 'number' && Number.isInteger(e.count) && e.count > 0
          ? e.count
          : 1;
      const key = `${e.format}:${e.value}`;
      const at = byCode.get(key);
      if (at !== undefined) {
        const prev = out[at] as Extract<BatchEntry, { kind: 'barcode' }>;
        out[at] = { ...prev, count: prev.count + n };
      } else {
        byCode.set(key, out.length);
        out.push({
          kind: 'barcode',
          value: e.value,
          format: e.format,
          checksumValid: !!e.checksumValid,
          count: n,
        });
      }
    } else if (e.kind === 'label') {
      if (typeof e.text === 'string' && e.text.trim()) {
        out.push(readLabel(e.text));
      }
    }
  }
  return out;
}

/** Parse the JSON the native scanner returns (bad JSON → empty batch). */
export function parseBatchJson(json: string | null | undefined): BatchEntry[] {
  if (!json) {
    return [];
  }
  try {
    const raw = JSON.parse(json);
    return Array.isArray(raw) ? mergeBatch(raw as RawBatchEntry[]) : [];
  } catch {
    return [];
  }
}

export type ScanErrorCode =
  | 'CANCELLED'
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'NO_ACTIVITY'
  | 'BUSY'
  | 'UNSUPPORTED'
  | 'FAILED';

export class ScanError extends Error {
  code: ScanErrorCode;
  constructor(code: ScanErrorCode, message: string) {
    super(message);
    this.name = 'ScanError';
    this.code = code;
  }
}

type NativeScan = {
  isAvailable(): Promise<boolean>;
  scan(options: {
    mode: ScanMode;
    allowModeSwitch: boolean;
    labels: ScanLabels;
  }): Promise<ScanResult>;
  scanBatch(options: {
    labels: BatchScanLabels;
  }): Promise<{ kind: 'batch'; json: string }>;
  decodeImage(
    uri: string,
  ): Promise<{ value: string; format: BarcodeFormat; checksumValid: boolean }[]>;
};

const native: NativeScan | undefined =
  Platform.OS === 'android'
    ? (NativeModules?.SmartScanModule as NativeScan | undefined)
    : undefined;

const KNOWN: ScanErrorCode[] = [
  'CANCELLED',
  'PERMISSION_DENIED',
  'NO_CAMERA',
  'NO_ACTIVITY',
  'BUSY',
];

function wrap(e: unknown): ScanError {
  if (e instanceof ScanError) {
    return e;
  }
  const code = (e as { code?: string })?.code as ScanErrorCode;
  return new ScanError(
    KNOWN.includes(code) ? code : 'FAILED',
    (e as Error)?.message || 'Scanning failed',
  );
}

export interface PermissionText {
  title: string;
  message: string;
  ok: string;
  cancel: string;
}

export const smartScan = {
  isSupported(): boolean {
    return !!native;
  },

  async hasCamera(): Promise<boolean> {
    if (!native) {
      return false;
    }
    return native.isAvailable().catch(() => false);
  },

  /** Ask for the camera with a rationale. True when granted. */
  async ensureCameraPermission(text: PermissionText): Promise<boolean> {
    if (Platform.OS !== 'android') {
      return false;
    }
    const perm = PermissionsAndroid.PERMISSIONS.CAMERA;
    if (await PermissionsAndroid.check(perm)) {
      return true;
    }
    const r = await externalActivity.run(() =>
      PermissionsAndroid.request(perm, {
        title: text.title,
        message: text.message,
        buttonPositive: text.ok,
        buttonNegative: text.cancel,
      }),
    );
    return r === PermissionsAndroid.RESULTS.GRANTED;
  },

  /** Full-screen scanner. Resolves null if the user closes it. */
  async scan(
    mode: ScanMode,
    labels: ScanLabels,
    allowModeSwitch = true,
  ): Promise<ScanResult | null> {
    if (!native) {
      throw new ScanError('UNSUPPORTED', 'Scanning is not available here');
    }
    try {
      return await externalActivity.run(() =>
        native.scan({ mode, allowModeSwitch, labels }),
      );
    } catch (e) {
      const err = wrap(e);
      if (err.code === 'CANCELLED') {
        return null;
      }
      throw err;
    }
  },

  /**
   * Continuous scanner: keeps the camera open, collects codes and label reads in an on-camera tray,
   * and resolves the whole batch on "Done" (null if the user cancels).
   */
  async scanBatch(labels: BatchScanLabels): Promise<BatchEntry[] | null> {
    if (!native || typeof native.scanBatch !== 'function') {
      throw new ScanError('UNSUPPORTED', 'Scanning is not available here');
    }
    try {
      const r = await externalActivity.run(() => native.scanBatch({ labels }));
      return parseBatchJson(r?.json);
    } catch (e) {
      const err = wrap(e);
      if (err.code === 'CANCELLED') {
        return null;
      }
      throw err;
    }
  },

  /** Barcodes on a still photo (fallback when the live camera can't be used). */
  async decodeImage(uri: string): Promise<ScannedCode[]> {
    if (!native) {
      return [];
    }
    try {
      const found = await native.decodeImage(uri);
      return found.map(f => ({ kind: 'barcode' as const, ...f }));
    } catch (e) {
      throw wrap(e);
    }
  },

  /** OCR an MRP / shelf-label photo on the device and extract prices. The temp photo is deleted. */
  async readPrice(uri: string): Promise<MrpReading & { text: string | null }> {
    try {
      const text = await receiptOcr.readText(uri);
      return { ...parseMrp(text), text };
    } finally {
      mediaCapture.deleteTemp(uri);
    }
  },

  /**
   * Fallback without the live scanner: pick a photo, then look for a barcode (barcode mode) or read
   * the price label (MRP mode). Resolves null if the user cancels.
   */
  async fromPhoto(
    mode: ScanMode,
  ): Promise<
    | { kind: 'barcode'; codes: ScannedCode[] }
    | { kind: 'mrp'; reading: MrpReading & { text: string | null } }
    | null
  > {
    const img = await mediaCapture.pickReceiptImage();
    if (!img) {
      return null;
    }
    if (mode === 'mrp') {
      return { kind: 'mrp', reading: await smartScan.readPrice(img.uri) };
    }
    try {
      return { kind: 'barcode', codes: await smartScan.decodeImage(img.uri) };
    } finally {
      mediaCapture.deleteTemp(img.uri);
    }
  },
};
