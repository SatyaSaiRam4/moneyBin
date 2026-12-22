import type { HttpClient } from '../client';
import type { QuickPayApi } from '../quickpayTypes';

export const quickpayResource = (http: HttpClient): QuickPayApi => ({
  postPaymentName: body =>
    http.request('/v1/events/name', { method: 'POST', body, retries: 1 }),
  personNames: () => http.request('/v1/persons/names'),
  postPaymentNote: body =>
    http.request('/v1/events/note', { method: 'POST', body, retries: 1 }),
  mayaPaymentNote: body =>
    http.request('/v1/maya/payment-note', {
      method: 'POST',
      body,
      timeoutMs: 30000,
    }),
});
