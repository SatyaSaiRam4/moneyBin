import { resolveBase, type BaseUrlSource } from '../serverPool';
import type {
  Attachment,
  AttachmentLink,
  AttachmentsApi,
  AttachmentUsage,
} from '../attachmentTypes';
import type { HttpClient } from '../client';
import type { Transaction } from '../types';

/** HTTP implementation of the receipts & voice-notes endpoints (multipart upload, signed links). */
export const attachmentsResource = (
  http: HttpClient,
  baseUrl?: BaseUrlSource,
): AttachmentsApi => ({
  uploadAttachment: body => {
    const form = new FormData();
    const ext = body.kind === 'voice' ? 'm4a' : 'jpg';
    // React Native's FormData streams the file:// URI itself
    form.append('file', {
      uri: body.uri,
      name: `${body.kind}.${ext}`,
      type: body.mime_type,
    } as unknown as Blob);
    form.append('kind', body.kind);
    if (body.transaction_id) {
      form.append('transaction_id', body.transaction_id);
    }
    if (body.transcript) {
      form.append('transcript', body.transcript);
    }
    if (body.duration_ms !== null && body.duration_ms !== undefined) {
      form.append('duration_ms', String(Math.round(body.duration_ms)));
    }
    if (body.ocr_json) {
      form.append('ocr_json', JSON.stringify(body.ocr_json));
    }
    return http.request<Attachment>('/v1/attachments', {
      method: 'POST',
      form,
      timeoutMs: 60000,
    });
  },
  listAttachments: filter =>
    http.request<Attachment[]>('/v1/attachments', {
      query: { transaction_id: filter?.transaction_id, kind: filter?.kind },
    }),
  getAttachment: id => http.request<Attachment>(`/v1/attachments/${id}`),
  getAttachmentLink: async (id, variant) => {
    const link = await http.request<AttachmentLink>(
      `/v1/attachments/${id}/link`,
      {
        method: 'POST',
        query: variant === 'thumb' ? { variant: 'thumb' } : undefined,
      },
    );
    return {
      ...link,
      url: /^https?:/.test(link.url) ? link.url : `${resolveBase(baseUrl)}${link.url}`,
    };
  },
  updateAttachment: (id, patch) =>
    http.request<Attachment>(`/v1/attachments/${id}`, {
      method: 'PATCH',
      body: patch,
    }),
  deleteAttachment: async id => {
    await http.request<void>(`/v1/attachments/${id}`, { method: 'DELETE' });
  },
  deleteAllAttachments: kind =>
    http.request<{ deleted: number }>('/v1/attachments', {
      method: 'DELETE',
      query: { kind, confirm: 'DELETE' },
    }),
  getAttachmentUsage: () =>
    http.request<AttachmentUsage>('/v1/attachments/usage'),
  setAttachmentRetention: months =>
    http.request('/v1/attachments/retention', {
      method: 'PUT',
      body: { retention_months: months },
    }),
  applyReceipt: (txId, body) =>
    http.request<Transaction>(`/v1/transactions/${txId}/apply-receipt`, {
      method: 'POST',
      body,
    }),
});
