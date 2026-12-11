import type { Api } from '../Api';
import type { HttpClient } from '../client';
import type { AiAnswer, AiInsight, AiMessage, AiSuggestions } from '../types';

/** AI assistant endpoints (Backend/API_CONTRACT.md → "AI assistant"). */
export const aiResource = (
  http: HttpClient,
): Pick<
  Api,
  | 'askAi'
  | 'getAiHistory'
  | 'clearAiHistory'
  | 'getAiSuggestions'
  | 'getAiInsights'
> => ({
  askAi: (question, conversationId) =>
    http.request<AiAnswer>('/v1/ai/ask', {
      method: 'POST',
      body: { question, conversation_id: conversationId ?? null },
      // tool rounds + model latency; the server itself times out each model call
      timeoutMs: 60000,
    }),
  getAiHistory: async conversationId =>
    (
      await http.request<{ items: AiMessage[] }>('/v1/ai/history', {
        query: { conversation_id: conversationId },
      })
    ).items,
  clearAiHistory: async () => {
    const r = await http.request<{ deleted: number }>('/v1/ai/history', {
      method: 'DELETE',
    });
    return { deleted: r?.deleted ?? 0 };
  },
  getAiSuggestions: () => http.request<AiSuggestions>('/v1/ai/suggestions'),
  getAiInsights: async () =>
    (await http.request<{ items: AiInsight[] }>('/v1/ai/insights')).items,
});
