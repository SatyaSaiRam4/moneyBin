import type { ReportsApi } from '../reportsApi';
import type { HttpClient } from '../client';

const acct = (id?: string) => (id && id !== 'all' ? id : undefined);

export const reportsResource = (http: HttpClient): ReportsApi => ({
  getSavingsReport: q =>
    http.request('/v1/reports/savings', {
      query: { from: q.from, to: q.to, account_id: acct(q.account_id) },
    }),
  getSpendingReport: q =>
    http.request('/v1/reports/spending', {
      query: {
        from: q.from,
        to: q.to,
        group_by: q.group_by,
        account_id: acct(q.account_id),
      },
    }),
  createReportExport: body =>
    http.request('/v1/reports/export', {
      method: 'POST',
      body,
      timeoutMs: 60000,
    }),
});
