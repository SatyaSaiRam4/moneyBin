import { resolveBase, type BaseUrlSource } from '../serverPool';
import type {
  AccuracyApi,
  BalanceHistory,
  DeletionStatus,
  ExportLink,
  PersonMerge,
  RestoreResult,
  ShareLink,
  StatementReconciliation,
  StatementReconciliationItem,
  TransactionHealth,
  TransferSuggestion,
  UnmergeResult,
} from '../accuracyTypes';
import type { HttpClient } from '../client';
import type { ImportJob, Transaction } from '../types';

/** HTTP implementation of the accuracy / privacy endpoints. */
export const accuracyResource = (
  http: HttpClient,
  baseUrl?: BaseUrlSource,
): AccuracyApi => ({
  getStatementReconciliation: id =>
    http.request<StatementReconciliation>(`/v1/reconciliation/statement/${id}`),
  addMissingStatementRows: (id, row_numbers) =>
    http.request<StatementReconciliation>(
      `/v1/reconciliation/statement/${id}/add`,
      { method: 'POST', body: { row_numbers }, timeoutMs: 60000 },
    ),
  listStatementReconciliations: async () =>
    (
      await http.request<{ items: StatementReconciliationItem[] }>(
        '/v1/reconciliation/statements',
      )
    ).items,
  flagTransactions: transaction_ids =>
    http.request<{ flagged: number }>('/v1/reconciliation/flag', {
      method: 'POST',
      body: { transaction_ids },
    }),

  listTransferSuggestions: async () =>
    (
      await http.request<{ items: TransferSuggestion[] }>(
        '/v1/transfers/suggestions',
      )
    ).items,
  confirmTransfer: async (transaction_ids, kind) =>
    (
      await http.request<{ transactions: Transaction[] }>(
        '/v1/transfers/suggestions/confirm',
        { method: 'POST', body: { transaction_ids, kind } },
      )
    ).transactions,
  dismissTransfer: async transaction_ids => {
    await http.request<void>('/v1/transfers/suggestions/dismiss', {
      method: 'POST',
      body: { transaction_ids },
    });
  },

  getTransactionHealth: () =>
    http.request<TransactionHealth>('/v1/accuracy/health'),

  getBalanceHistory: (id, range) =>
    http.request<BalanceHistory>(`/v1/accounts/${id}/balance-history`, {
      query: { from: range?.from, to: range?.to },
    }),

  listPersonMerges: async id =>
    (await http.request<{ items: PersonMerge[] }>(`/v1/persons/${id}/merges`))
      .items,
  unmergePerson: (id, merge_id) =>
    http.request<UnmergeResult>(`/v1/persons/${id}/unmerge`, {
      method: 'POST',
      body: { merge_id },
    }),

  createPersonReport: (person_id, opts) =>
    http.request<ExportLink>('/v1/exports', {
      method: 'POST',
      body: { type: 'person', format: 'pdf', person_id, ...opts },
    }),
  createFullExportLink: () =>
    http.request<ExportLink>('/v1/exports', {
      method: 'POST',
      body: { type: 'all', format: 'json', delivery: 'link' },
    }),
  restoreAccount: exportJson =>
    http.request<RestoreResult>('/v1/account/restore', {
      method: 'POST',
      rawBody: { contentType: 'application/json', body: exportJson },
      timeoutMs: 120000,
    }),
  absoluteUrl: path => `${resolveBase(baseUrl)}${path}`,

  getDeletionStatus: () => http.request<DeletionStatus>('/v1/account/deletion'),
  cancelDeletion: () =>
    http.request<DeletionStatus>('/v1/account/cancel-deletion', {
      method: 'POST',
    }),
  deleteAccountNow: () =>
    http.request<{ status: 'deleted' }>('/v1/account/delete-now', {
      method: 'POST',
      body: { confirm: 'DELETE' },
    }),

  createShareLink: id =>
    http.request<ShareLink>(`/v1/persons/${id}/share-links`, {
      method: 'POST',
      body: {},
    }),
  listShareLinks: async id =>
    (
      await http.request<{ items: ShareLink[] }>(
        `/v1/persons/${id}/share-links`,
      )
    ).items,
  revokeShareLink: async id => {
    await http.request<void>(`/v1/share-links/${id}`, { method: 'DELETE' });
  },

  createStatementImport: (file, opts) => {
    const form = new FormData();
    // React Native FormData streams a file URI (content:// or file://) as a part.
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type:
        file.type ??
        (file.name.toLowerCase().endsWith('.pdf')
          ? 'application/pdf'
          : 'text/csv'),
    } as unknown as Blob);
    if (opts?.password) {
      form.append('password', opts.password);
    }
    if (opts?.account_id) {
      form.append('account_id', opts.account_id);
    }
    return http.request<ImportJob>('/v1/imports', {
      method: 'POST',
      form,
      timeoutMs: 90000,
    });
  },
});
