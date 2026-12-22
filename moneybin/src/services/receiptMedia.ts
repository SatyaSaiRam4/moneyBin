/**
 * Glue for receipts on the phone: OCR → parsed fields (demo mode returns canned results), and
 * loading an attachment's bytes for display WITHOUT any disk cache (signed link → fetch → data URI,
 * kept in a small in-memory LRU only).
 */
import type { Api } from '../api/Api';
import type {
  AttachmentVariant,
  ParsedReceipt,
} from '../api/attachmentTypes';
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
// Files never change once uploaded, so a cached copy is always right. Thumbnails (~20 KB) are what lists
// show; the full photo (~250 KB) is fetched only when it is opened.
const MAX_FULL = 12;
const MAX_THUMBS = 64;
const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

function cacheKey(id: string, variant: AttachmentVariant): string {
  return variant === 'thumb' ? `${id}:thumb` : id;
}

function remember(key: string, uri: string) {
  cache.delete(key);
  cache.set(key, uri);
  const thumb = key.endsWith(':thumb');
  const max = thumb ? MAX_THUMBS : MAX_FULL;
  const same = [...cache.keys()].filter(k => k.endsWith(':thumb') === thumb);
  for (let i = 0; i < same.length - max; i += 1) {
    cache.delete(same[i]);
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

async function load(
  api: Api,
  id: string,
  variant: AttachmentVariant,
): Promise<string> {
  const link = await api.getAttachmentLink(id, variant);
  let uri = link.url;
  if (/^https?:/.test(uri)) {
    const res = await fetch(uri, { headers: { 'Cache-Control': 'no-store' } });
    if (!res.ok) {
      throw new Error(`could not load file (${res.status})`);
    }
    uri = await blobToDataUri(await res.blob());
  }
  return uri;
}

/**
 * A displayable URI for an attachment (data: for server files, so nothing is cached on disk).
 * `thumb` loads the small list thumbnail (the full photo, if the full one is already in memory).
 * Two screens asking for the same file at once share one download.
 */
export async function attachmentImageUri(
  api: Api,
  id: string,
  variant: AttachmentVariant = 'full',
): Promise<string> {
  const key = cacheKey(id, variant);
  const hit = cache.get(key) ?? (variant === 'thumb' ? cache.get(id) : undefined);
  if (hit) {
    remember(key, hit);
    return hit;
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending;
  }
  const p = load(api, id, variant)
    .then(uri => {
      remember(key, uri);
      return uri;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** A playable URI for a voice note (a fresh 5-minute signed link). */
export async function attachmentAudioUri(api: Api, id: string): Promise<string> {
  return (await api.getAttachmentLink(id)).url;
}

export function forgetAttachment(id: string): void {
  cache.delete(id);
  cache.delete(cacheKey(id, 'thumb'));
}

export function clearAttachmentCache(): void {
  cache.clear();
}
