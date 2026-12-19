/** The phone sends the fields the server needs to keep a spoken "yes" safe (see Backend maya confirm rules). */
import { mayaResource } from '../src/api/resources/maya';
import { ApiError } from '../src/api/client';

function fakeHttp() {
  const calls: { path: string; opts: any }[] = [];
  const http = {
    request: async (path: string, opts: any) => {
      calls.push({ path, opts });
      return {};
    },
  } as any;
  return { http, calls };
}

test('a spoken yes is sent as voice with its own turn id, the speech-end gap and the confidence', async () => {
  const { http, calls } = fakeHttp();
  await mayaResource(http).mayaConfirm('a1', 'key-1', undefined, {
    source: 'voice',
    clientTurnId: 'v-123',
    mayaSpeechEndedMsAgo: 2400,
    sttConfidence: 0.93,
  });
  expect(calls[0].path).toBe('/v1/maya/actions/a1/confirm');
  expect(calls[0].opts.body).toMatchObject({
    idempotency_key: 'key-1',
    source: 'voice',
    client_turn_id: 'v-123',
    maya_speech_ended_ms_ago: 2400,
    stt_confidence: 0.93,
  });
});

test('a tap is the default, with a turn id derived from the idempotency key', async () => {
  const { http, calls } = fakeHttp();
  await mayaResource(http).mayaConfirm('a1', 'key-9');
  expect(calls[0].opts.body).toMatchObject({ source: 'tap', client_turn_id: 'tap-key-9' });
});

test('a chat turn carries its turn id, the recogniser alternatives and a tapped choice', async () => {
  const { http, calls } = fakeHttp();
  await mayaResource(http).mayaChat({
    text: 'send to ramesh',
    lang: 'en',
    client_turn_id: 'turn-12345678',
    stt: { confidence: 0.6, alternatives: [{ text: 'send to ramesh' }, { text: 'send to rakesh' }] },
    choice: { slot: 'person', value: 'p-2' },
  });
  expect(calls[0].opts.body).toMatchObject({
    client_turn_id: 'turn-12345678',
    stt: { confidence: 0.6 },
    choice: { slot: 'person', value: 'p-2' },
  });
});

test('the needs_tap refusal is a known error code the screen can recognise', () => {
  const e = new ApiError('needs_tap', 'tap to confirm', 409);
  expect(e.code).toBe('needs_tap');
});
