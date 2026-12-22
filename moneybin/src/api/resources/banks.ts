import type { BanksApi } from '../bankTypes';
import type { HttpClient } from '../client';

export const banksResource = (http: HttpClient): BanksApi => ({
  listBanks: q =>
    http.request(`/v1/banks${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getBankPolicy: since =>
    http.request(`/v1/banks/policy?since_version=${Math.max(0, since | 0)}`),
  getMyBanks: () => http.request('/v1/me/banks'),
  setMyBanks: bankIds =>
    http.request('/v1/me/banks', { method: 'PUT', body: { bank_ids: bankIds } }),
  getTrackingCoverage: () => http.request('/v1/events/coverage'),
});
