import type { Api } from '../Api';
import type { HttpClient } from '../client';
import type { Dashboard, Report, ReviewInbox } from '../types';

export const insightsResource = (
  http: HttpClient,
): Pick<Api, 'getReconciliation' | 'getDashboard' | 'getReport'> => ({
  getReconciliation: () => http.request<ReviewInbox>('/v1/reconciliation'),
  getDashboard: month =>
    http.request<Dashboard>('/v1/dashboard', {
      query: { month },
      cacheMs: 5000,
    }),
  getReport: params => http.request<Report>('/v1/reports', { query: params }),
});
