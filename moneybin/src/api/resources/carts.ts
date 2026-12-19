import type { CartsApi } from '../cartTypes';
import type { HttpClient } from '../client';

/** HTTP implementation of the Smart Cart endpoints (Backend/API_CONTRACT.md, "Smart Cart"). */
export const cartsResource = (http: HttpClient): CartsApi => ({
  listCarts: filter =>
    http.request('/v1/carts', {
      query: {
        status: filter?.status,
        limit: filter?.limit,
        offset: filter?.offset,
      },
    }),
  getCart: (id, opts) =>
    http.request(`/v1/carts/${id}`, {
      query: { include_deleted: opts?.include_deleted },
    }),
  putCart: (id, body) =>
    http.request(`/v1/carts/${id}`, { method: 'PUT', body, timeoutMs: 30000 }),
  deleteCart: async id => {
    await http.request<void>(`/v1/carts/${id}`, { method: 'DELETE' });
  },
  putCartItem: (cartId, itemId, body) =>
    http.request(`/v1/carts/${cartId}/items/${itemId}`, {
      method: 'PUT',
      body,
    }),
  cancelCart: id => http.request(`/v1/carts/${id}/cancel`, { method: 'POST' }),
  resumeCart: id => http.request(`/v1/carts/${id}/resume`, { method: 'POST' }),
  getPaymentCandidates: (id, amount_paise) =>
    http.request(`/v1/carts/${id}/payment-candidates`, {
      query: { amount_paise },
    }),
  completeCart: (id, body) =>
    http.request(`/v1/carts/${id}/complete`, { method: 'POST', body }),
  linkCartPayment: (id, transaction_id) =>
    http.request(`/v1/carts/${id}/link`, {
      method: 'POST',
      body: { transaction_id },
    }),
  unlinkCartPayment: id =>
    http.request(`/v1/carts/${id}/link`, { method: 'DELETE' }),
  reconcileCart: (id, body) =>
    http.request(`/v1/carts/${id}/reconcile`, { method: 'POST', body }),
  applyBill: (id, body) =>
    http.request(`/v1/carts/${id}/apply-bill`, { method: 'POST', body, timeoutMs: 30000 }),
  lookupProduct: (code, format) =>
    http.request(`/v1/products/${encodeURIComponent(code)}`, {
      query: { format: format ?? undefined },
      timeoutMs: 8000,
      retries: 0,
    }),
  listMyProducts: async () =>
    (await http.request<{ items: never[] }>('/v1/products/mine')).items,
  getProductHistory: async q =>
    (
      await http.request<{ items: never[] }>('/v1/carts/history/products', {
        query: { q },
      })
    ).items,
  getPriceHistory: async key =>
    (
      await http.request<{ points: never[] }>('/v1/carts/history/price', {
        query: { key },
      })
    ).points,
});
