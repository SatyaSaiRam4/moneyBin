import type { Api, ImportFileInput } from '../Api';
import type { HttpClient } from '../client';
import type { ImportJob } from '../types';

/**
 * Upload a picked statement file (PDF or CSV) to POST /v1/imports as real multipart.
 * React Native's FormData streams the content:// URI itself, so binary PDFs are sent intact.
 */
export const importFilesResource = (
  http: HttpClient,
): Pick<Api, 'createImportFile'> => ({
  createImportFile: (file: ImportFileInput, opts) => {
    const form = new FormData();
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType,
    } as unknown as Blob);
    if (opts?.mapping) {
      form.append('mapping', JSON.stringify(opts.mapping));
    }
    if (opts?.password) {
      form.append('password', opts.password);
    }
    return http.request<ImportJob>('/v1/imports', {
      method: 'POST',
      form,
      timeoutMs: 90000,
    });
  },
});
