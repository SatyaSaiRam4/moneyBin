import type { HttpClient } from '../client';
import type { MayaApi } from '../mayaTypes';

/** Maya endpoints (Backend/API_CONTRACT.md → "Maya"). */
export const mayaResource = (http: HttpClient): MayaApi => ({
  // A cold Render instance takes ~50 s to wake: give the ping time, never retry-storm it.
  mayaWarmup: () =>
    http.request('/v1/maya/warmup', { timeoutMs: 70000, retries: 0 }),
  mayaChat: body =>
    http.request('/v1/maya/chat', {
      method: 'POST',
      body: {
        text: body.text,
        conversation_id: body.conversation_id ?? null,
        lang: body.lang,
        context: body.context ?? null,
        client_turn_id: body.client_turn_id ?? null,
        stt: body.stt ?? null,
        choice: body.choice ?? null,
        ...(body.capture_state ? { capture_state: body.capture_state } : {}),
      },
      // the server stops its own model work at MAYA_DEADLINE_S (25 s); the rest covers a cold start
      timeoutMs: 80000,
    }),
  mayaPropose: body =>
    http.request('/v1/maya/actions', {
      method: 'POST',
      body,
      timeoutMs: 70000,
    }),
  mayaConfirm: (id, idempotencyKey, changes, meta) =>
    http.request(`/v1/maya/actions/${id}/confirm`, {
      method: 'POST',
      body: {
        idempotency_key: idempotencyKey,
        changes: changes ?? null,
        // the server requires these; a tap is the default so existing callers stay correct
        source: meta?.source ?? 'tap',
        client_turn_id:
          meta?.clientTurnId ?? `tap-${idempotencyKey}`.slice(0, 64),
        maya_speech_ended_ms_ago: meta?.mayaSpeechEndedMsAgo ?? null,
        stt_confidence: meta?.sttConfidence ?? null,
      },
      timeoutMs: 70000,
      // safe to retry: the idempotency key makes a repeated Yes a no-op
      retries: 2,
    }),
  mayaUsage: () => http.request('/v1/maya/usage'),
  mayaCancel: id =>
    http.request(`/v1/maya/actions/${id}/cancel`, { method: 'POST' }),
});
