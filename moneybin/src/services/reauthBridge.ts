/**
 * "Confirm it's you" bridge (Phase 1B recent auth).
 *
 * The API client calls `requestReauth()` when the server answers 403 `reauth_required`. The mounted
 * <ConfirmItsYouSheet/> registers a handler that shows the sheet and resolves true once the person has
 * re-checked (the new access token is already stored), false if they cancel. Only one sheet at a time:
 * concurrent requests share the same answer.
 */
type Handler = () => Promise<boolean>;

let handler: Handler | null = null;
let inflight: Promise<boolean> | null = null;

export function setReauthHandler(h: Handler | null): () => void {
  handler = h;
  return () => {
    if (handler === h) {
      handler = null;
    }
  };
}

export function requestReauth(): Promise<boolean> {
  if (!handler) {
    return Promise.resolve(false);
  }
  if (!inflight) {
    inflight = handler()
      .catch(() => false)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
