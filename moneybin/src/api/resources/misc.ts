import type { Api } from '../Api';
import { unwrapList, type HttpClient } from '../client';
import type { Consent, Page } from '../types';
import type { Device } from '../deviceTypes';

export const miscResource = (
  http: HttpClient,
): Pick<
  Api,
  | 'exportData'
  | 'listConsents'
  | 'setConsent'
  | 'registerDevice'
  | 'postSupport'
> => ({
  exportData: body =>
    http.request<string>('/v1/exports', {
      method: 'POST',
      body,
      rawText: true,
      timeoutMs: 60000,
    }),
  listConsents: async () =>
    unwrapList(await http.request<Page<Consent> | Consent[]>('/v1/consents')),
  setConsent: body =>
    http.request<Consent>('/v1/consents', { method: 'POST', body }),
  registerDevice: async body =>
    (await http.request<Device | undefined>('/v1/devices', {
      method: 'POST',
      body,
    })) ?? undefined,
  postSupport: async body => {
    await http.request<void>('/v1/support', { method: 'POST', body });
  },
});
