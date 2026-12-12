import type { Api } from '../Api';
import type { HttpClient } from '../client';
import type { ImportJob } from '../types';

export const importsResource = (
  http: HttpClient,
): Pick<Api, 'createImport' | 'getImport' | 'confirmImport'> => ({
  createImport: (csvText, mapping, opts) => {
    // The backend expects multipart/form-data with a `file` part named import.csv.
    // React Native's FormData cannot reliably carry an in-memory Blob, so the
    // multipart body is encoded by hand (equivalent on the wire).
    const boundary = `----MoneyTrack${Date.now().toString(16)}`;
    const parts = [
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="import.csv"\r\nContent-Type: text/csv\r\n\r\n${csvText}\r\n`,
    ];
    if (mapping) {
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="mapping"\r\n\r\n${JSON.stringify(
          mapping,
        )}\r\n`,
      );
    }
    if (opts?.account_id) {
      parts.push(
        `--${boundary}\r\nContent-Disposition: form-data; name="account_id"\r\n\r\n${opts.account_id}\r\n`,
      );
    }
    const body = `${parts.join('')}--${boundary}--\r\n`;
    return http.request<ImportJob>('/v1/imports', {
      method: 'POST',
      rawBody: {
        contentType: `multipart/form-data; boundary=${boundary}`,
        body,
      },
      timeoutMs: 60000,
    });
  },
  getImport: id => http.request<ImportJob>(`/v1/imports/${id}`),
  confirmImport: (id, skip_rows) =>
    http.request<ImportJob>(`/v1/imports/${id}/confirm`, {
      method: 'POST',
      body: { skip_rows },
      timeoutMs: 60000,
    }),
});
