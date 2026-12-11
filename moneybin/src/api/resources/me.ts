import type { Api } from '../Api';
import type { HttpClient } from '../client';
import type { Me } from '../types';

export const meResource = (
  http: HttpClient,
): Pick<Api, 'getMe' | 'updateMe' | 'deleteMyAccount'> => ({
  getMe: () => http.request<Me>('/v1/me'),
  updateMe: patch =>
    http.request<Me>('/v1/me', { method: 'PATCH', body: patch }),
  deleteMyAccount: () =>
    http.request<{ status: string }>('/v1/account', { method: 'DELETE' }),
});
