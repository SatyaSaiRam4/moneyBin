/**
 * Glue for receipts on the phone: OCR → parsed fields (demo mode returns canned results), and
 * loading an attachment's bytes for display WITHOUT any disk cache (signed link → fetch → data URI,
 * kept in a small in-memory LRU only).
 */
import type { Api } from '../api/Api';
import type { ParsedReceipt } from '../api/attachmentTypes';
import { DEMO_RECEIPT_TEXT_NEW } from '../api/mock/mockMediaAssets';
import type { Lang } from '../i18n';
import { receiptOcr } from '../native/receiptOcr';
import { istDayKey } from '../utils/date';
import { isEmptyReceipt, parseReceipt } from '../utils/receiptParse';

/**
 * Read a receipt photo on the phone. Returns null when OCR isn't available or found nothing.
 * Demo mode always returns a canned (clearly sample) result.
 */
export async function readReceipt(
  uri: string,
  opts: { demo: boolean; lang: Lang },
): Promise<ParsedReceipt | null> {
  if (opts.demo) {
    const day = istDayKey(new Date()).split('-').reverse().join('/');
    return parseReceipt(DEMO_RECEIPT_TEXT_NEW.replace('{date}', day));
  }
  if (!receiptOcr.isSupported()) {
    return null;
  }
  try {
    const text = await receiptOcr.readText(uri, opts.lang === 'hi');
    if (!text) {
      return null;
    }
    const parsed = parseReceipt(text);
    return isEmptyReceipt(parsed) ? null : parsed;
  } catch {
    return null;
  }
}

// ---------------- in-memory image cache ----------------
const MAX_ENTRIES = 16;
const cache = new Map<string, string>();

function remember(id: string, uri: string) {
  cache.delete(id);
  cache.set(id, uri);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    cache.delete(oldest);
  }
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('could not read image'));
    reader.readAsDataURL(blob);
  });
}

/** A displayable URI for an attachment (data: for server files, so nothing is cached on disk). */
export async function attachmentImageUri(
  api: Api,
  id: string,
): Promise<string> {
  const hit = cache.get(id);
  if (hit) {
    remember(id, hit);
    return hit;
  }
  const link = await api.getAttachmentLink(id);
  let uri = link.url;
  if (/^https?:/.test(uri)) {
    const res = await fetch(uri, { headers: { 'Cache-Control': 'no-store' } });
    if (!res.ok) {
      throw new Error(`could not load file (${res.status})`);
    }
    uri = await blobToDataUri(await res.blob());
  }
  remember(id, uri);
  return uri;
}

/** A playable URI for a voice note (a fresh 5-minute signed link). */
export async function attachmentAudioUri(api: Api, id: string): Promise<string> {
  return (await api.getAttachmentLink(id)).url;
}

export function forgetAttachment(id: string): void {
  cache.delete(id);
}

export function clearAttachmentCache(): void {
  cache.clear();
}
