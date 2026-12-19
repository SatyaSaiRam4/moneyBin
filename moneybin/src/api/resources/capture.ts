import type { CaptureApi, SourceSplitResult } from '../captureTypes';
import { unwrapList, type HttpClient } from '../client';
import type { Account, Transaction, UnsureEvent } from '../types';

export const captureResource = (http: HttpClient): CaptureApi => ({
  listDetectedAccounts: async () =>
    unwrapList(
      await http.request<{ items: Account[] } | Account[]>(
        '/v1/accounts/detected',
      ),
    ),
  decideAccount: (id, decision, nickname) =>
    http.request<Account>(`/v1/accounts/${id}/decision`, {
      method: 'POST',
      body: nickname ? { decision, nickname } : { decision },
    }),
  listUnsureEvents: async () =>
    unwrapList(
      await http.request<{ items: UnsureEvent[] } | UnsureEvent[]>(
        '/v1/events/unsure',
      ),
    ),
  resolveUnsureEvent: (id, direction) =>
    http.request<Transaction>(`/v1/events/unsure/${id}/resolve`, {
      method: 'POST',
      body: { direction },
    }),
  ignoreUnsureEvent: async id => {
    await http.request<void>(`/v1/events/unsure/${id}/ignore`, {
      method: 'POST',
    });
  },
  splitTransactionSource: (txId, sourceId) =>
    http.request<SourceSplitResult>(
      `/v1/transactions/${txId}/sources/${sourceId}/split`,
      { method: 'POST' },
    ),
});
