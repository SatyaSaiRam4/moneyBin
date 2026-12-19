import type { HttpClient } from '../client';
import { unwrapList } from '../client';
import type {
  AppNotification,
  NotificationList,
  NotificationPrefs,
  ObligationRepayments,
  PeopleApi,
  PersonIdentity,
  PersonProfile,
  Question,
  QuestionResult,
  RepaymentSuggestion,
  SimilarPerson,
  MoneyPay,
  MoneyReceive,
} from '../peopleTypes';
import type { Obligation } from '../types';

export const peopleResource = (http: HttpClient): PeopleApi => ({
  listIdentities: async id =>
    unwrapList(
      await http.request<{ items: PersonIdentity[] }>(
        `/v1/persons/${id}/identities`,
      ),
    ),
  addIdentity: (id, body) =>
    http.request<PersonIdentity>(`/v1/persons/${id}/identities`, {
      method: 'POST',
      body,
    }),
  removeIdentity: async (id, identityId) => {
    await http.request<void>(`/v1/persons/${id}/identities/${identityId}`, {
      method: 'DELETE',
    });
  },
  similarPersons: async id =>
    unwrapList(
      await http.request<{ items: SimilarPerson[] }>(
        `/v1/persons/${id}/similar`,
      ),
    ),
  getPersonProfile: (id, range) =>
    http.request<PersonProfile>(`/v1/persons/${id}/profile`, {
      query: { from: range?.from, to: range?.to },
    }),
  listQuestions: async kind =>
    unwrapList(
      await http.request<{ items: Question[] }>('/v1/questions', {
        query: { kind },
      }),
    ),
  getQuestionQueue: async () =>
    unwrapList(
      await http.request<{ items: Question[] }>('/v1/questions/queue'),
    ),
  answerQuestion: (id, body) =>
    http.request<QuestionResult>(`/v1/questions/${id}/answer`, {
      method: 'POST',
      body,
    }),
  skipQuestion: async id => {
    await http.request<unknown>(`/v1/questions/${id}/skip`, {
      method: 'POST',
    });
  },
  getMoneyToReceive: opts =>
    http.request<MoneyReceive>('/v1/money/receive', { query: { ...opts } }),
  getMoneyToPay: opts =>
    http.request<MoneyPay>('/v1/money/pay', { query: { ...opts } }),
  createMoneyItem: body =>
    http.request<Obligation>('/v1/obligations', { method: 'POST', body }),
  getObligationRepayments: id =>
    http.request<ObligationRepayments>(`/v1/obligations/${id}/repayments`),
  listRepaymentSuggestions: async () =>
    unwrapList(
      await http.request<{ items: RepaymentSuggestion[] }>(
        '/v1/repayments/suggestions',
      ),
    ),
  confirmRepayment: (id, amount_paise) =>
    http.request<RepaymentSuggestion>(`/v1/repayments/${id}/confirm`, {
      method: 'POST',
      body: amount_paise ? { amount_paise } : {},
    }),
  rejectRepayment: id =>
    http.request<RepaymentSuggestion>(`/v1/repayments/${id}/reject`, {
      method: 'POST',
    }),
  undoRepayment: id =>
    http.request<RepaymentSuggestion>(`/v1/repayments/${id}/undo`, {
      method: 'POST',
    }),
  listNotifications: opts =>
    http.request<NotificationList>('/v1/notifications', {
      query: { unread: opts?.unread ? true : undefined, limit: 100 },
    }),
  getUnreadCount: async () =>
    (
      await http.request<{ unread_count: number }>(
        '/v1/notifications/unread-count',
      )
    ).unread_count,
  checkNotifications: () =>
    http.request<{ created: number; unread_count: number }>(
      '/v1/notifications/check',
      { method: 'POST' },
    ),
  markNotificationRead: id =>
    http.request<AppNotification>(`/v1/notifications/${id}/read`, {
      method: 'POST',
    }),
  markAllNotificationsRead: async () => {
    await http.request<unknown>('/v1/notifications/read-all', {
      method: 'POST',
    });
  },
  notificationAction: (id, body) =>
    http.request<{ notification: AppNotification }>(
      `/v1/notifications/${id}/action`,
      { method: 'POST', body },
    ),
  getNotificationPrefs: () =>
    http.request<NotificationPrefs>('/v1/notifications/preferences'),
  setNotificationPrefs: body =>
    http.request<NotificationPrefs>('/v1/notifications/preferences', {
      method: 'PUT',
      body,
    }),
});
