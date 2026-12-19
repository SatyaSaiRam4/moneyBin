/**
 * Get Maya ready BEFORE the first tap: wake the servers (Render free plan cold start ~50 s), create
 * the phone's speech recogniser and start the text-to-speech engine. Called when the app opens
 * (NativeBridges) and again when the Maya screen opens. Cheap, never throws, never blocks the UI.
 */
import type { Api } from '../api/Api';
import { speechToText } from '../native/speechToText';
import { textToSpeech } from '../native/textToSpeech';

const SERVER_FRESH_MS = 4 * 60 * 1000;
let lastServer: { api: Api; at: number; promise: Promise<boolean> } | null = null;

/** Ping the server once per api per few minutes. Resolves true when it answered. */
export function warmServer(api: Api | null | undefined, now = Date.now()): Promise<boolean> {
  if (!api || api.mode !== 'real') {
    return Promise.resolve(true);
  }
  if (lastServer && lastServer.api === api && now - lastServer.at < SERVER_FRESH_MS) {
    return lastServer.promise;
  }
  const promise = api
    .mayaWarmup()
    .then(() => true)
    .catch(() => {
      if (lastServer?.promise === promise) {
        lastServer = null; // try again next time
      }
      return false;
    });
  lastServer = { api, at: now, promise };
  return promise;
}

/** Everything that makes the first turn fast. */
export function warmMaya(api: Api | null | undefined, opts: { voice?: boolean } = {}): void {
  warmServer(api);
  if (opts.voice !== false) {
    speechToText.prepare().catch(() => undefined);
    textToSpeech.init().catch(() => undefined);
  }
}

/** Tests. */
export function resetWarm(): void {
  lastServer = null;
}
