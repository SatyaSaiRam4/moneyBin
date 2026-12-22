/**
 * Receipts & voice notes (A16 / C06 / F14) — "Receipts & voice notes" section of
 * Backend/API_CONTRACT.md. Files are encrypted on the server; OCR and speech-to-text run on the phone.
 */
import type { ISODateTime, Transaction, UUID } from './types';

export type AttachmentKind = 'receipt' | 'voice';

export interface ReceiptItem {
  name: string;
  amount_paise: number;
}

/** Fields read from a receipt on the phone. Stored as `ocr_json`. */
export interface ParsedReceipt {
  total_paise: number | null;
  /** YYYY-MM-DD */
  date: string | null;
  merchant: string | null;
  gstin: string | null;
  items: ReceiptItem[];
  /** 0..1 per field; 0 = not found */
  confidence: { total: number; date: number; merchant: number; items: number };
}

export interface Attachment {
  id: UUID;
  transaction_id: UUID | null;
  kind: AttachmentKind;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  ocr_json: ParsedReceipt | null;
  transcript: string | null;
  duration_ms: number | null;
  retention_months: number | null;
  retention_until: ISODateTime | null;
  created_at: ISODateTime;
}

export interface AttachmentUsage {
  used_bytes: number;
  quota_bytes: number;
  count: number;
  by_kind: Record<AttachmentKind, { count: number; bytes: number }>;
  retention_months: number | null;
  limits: {
    receipt_max_bytes: number;
    voice_max_bytes: number;
    voice_max_ms: number;
  };
}

export interface AttachmentUpload {
  kind: AttachmentKind;
  /** file:// (or data:) URI of the processed JPEG / recorded m4a */
  uri: string;
  mime_type: string;
  transaction_id?: UUID | null;
  transcript?: string | null;
  duration_ms?: number | null;
  ocr_json?: ParsedReceipt | null;
  /** client-side size, used by demo mode */
  size_bytes?: number;
}

export interface AttachmentLink {
  /** absolute URL, valid for `expires_in` seconds; no auth header needed */
  url: string;
  expires_in: number;
  mime_type: string;
  /** "thumb" = the 320 px list thumbnail of a receipt (older servers omit this: full file) */
  variant?: AttachmentVariant;
}

/** full = the stored file; thumb = a small (320 px, ~20 KB) JPEG for lists and chips */
export type AttachmentVariant = 'full' | 'thumb';

export interface AttachmentPatch {
  transaction_id?: UUID | null;
  transcript?: string | null;
  ocr_json?: ParsedReceipt | null;
  retention_months?: number | null;
}

export interface ApplyReceiptBody {
  attachment_id: UUID;
  use_amount?: boolean;
  use_date?: boolean;
  use_merchant?: boolean;
  amount_paise?: number;
  date?: string;
  merchant?: string;
  items?: { name: string; amount_paise: number; category_id?: UUID | null }[];
}

export const RETENTION_CHOICES = [3, 6, 12, 24] as const;
export const VOICE_MAX_MS = 60_000;

export interface AttachmentsApi {
  uploadAttachment(body: AttachmentUpload): Promise<Attachment>;
  listAttachments(filter?: {
    transaction_id?: UUID;
    kind?: AttachmentKind;
  }): Promise<Attachment[]>;
  getAttachment(id: UUID): Promise<Attachment>;
  getAttachmentLink(
    id: UUID,
    variant?: AttachmentVariant,
  ): Promise<AttachmentLink>;
  updateAttachment(id: UUID, patch: AttachmentPatch): Promise<Attachment>;
  deleteAttachment(id: UUID): Promise<void>;
  deleteAllAttachments(kind?: AttachmentKind): Promise<{ deleted: number }>;
  getAttachmentUsage(): Promise<AttachmentUsage>;
  setAttachmentRetention(months: number | null): Promise<{
    retention_months: number | null;
    updated: number;
    deleted: number;
  }>;
  applyReceipt(transactionId: UUID, body: ApplyReceiptBody): Promise<Transaction>;
}
