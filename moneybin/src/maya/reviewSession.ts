/**
 * "Review pending payments": Maya walks through needs-review payments ONE AT A TIME.
 *
 * The important rule: an answer is always applied to the payment that was ON SCREEN / SPOKEN when
 * the question was asked (`askedId`), never to "whatever is current now". Speech results can arrive
 * late (the user taps Skip while the recognizer is still finishing), so every answer carries the id
 * it belongs to and stale answers can never land on the wrong payment.
 */

export interface ReviewItem {
  id: string;
  amount_paise: number;
  direction: 'in' | 'out';
  who: string | null;
  date: string;
  note?: string | null;
}

export interface ReviewState {
  items: ReviewItem[];
  index: number;
  /** id -> what was done with it */
  handled: Record<string, 'answered' | 'skipped'>;
  stopped: boolean;
}

export type ReviewAction =
  | { type: 'purpose'; txId: string; purpose: string }
  | { type: 'skip'; txId: string }
  | { type: 'stop' }
  | {
      type: 'ignored';
      reason: 'already-handled' | 'unknown-id' | 'empty' | 'finished';
    };

export function startReview(items: ReviewItem[]): ReviewState {
  // oldest first is easiest to remember
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  return { items: sorted, index: 0, handled: {}, stopped: false };
}

export function currentItem(s: ReviewState): ReviewItem | null {
  if (s.stopped) {
    return null;
  }
  return s.items[s.index] ?? null;
}

export function isFinished(s: ReviewState): boolean {
  return s.stopped || s.index >= s.items.length;
}

export function progress(s: ReviewState): { done: number; total: number } {
  return { done: Object.keys(s.handled).length, total: s.items.length };
}

const SKIP_RE =
  /^(skip|next|later|pass|don'?t know|i don'?t know|not sure|taruvata|tarvata|taruvaata|baad mein|chhodo|chodo|aage|agla|pata nahi|teliyadu|theliyadu)$|^(తర్వాత|తెలియదు|వదిలేయి|बाद में|छोड़ो|आगे|पता नहीं)$/;
const STOP_RE =
  /^(stop|that'?s all|enough|finish|done|aapu|aapandi|chalu|bas|bas karo|ruko)$|^(ఆపు|చాలు|बस|रुको)$/;

/** Strip filler so "it was for groceries" / "groceries kosam" / "sabzi ke liye" -> the purpose. */
export function cleanPurpose(text: string): string {
  return text
    .trim()
    .replace(/[.!?।]+$/, '')
    .replace(
      /^(it was|that was|this was|it's|its|was|for|paid for|ad|adi|ye|yeh|vo|woh|wo)\s+/i,
      '',
    )
    .replace(/^(for)\s+/i, '')
    .replace(/\s+(kosam|కోసం|ke liye|के लिए|ki liye)$/i, '')
    .trim();
}

function advance(s: ReviewState): number {
  let i = s.index;
  while (i < s.items.length && s.handled[s.items[i].id]) {
    i += 1;
  }
  return i;
}

/**
 * Apply one answer. `askedId` is the id of the payment the question was about.
 * Returns the new state and what the app must do (update that exact transaction, skip, stop).
 */
export function answerReview(
  s: ReviewState,
  askedId: string,
  text: string,
): { state: ReviewState; action: ReviewAction } {
  if (s.stopped) {
    return { state: s, action: { type: 'ignored', reason: 'finished' } };
  }
  const raw = text.trim().toLowerCase();
  if (STOP_RE.test(raw)) {
    return { state: { ...s, stopped: true }, action: { type: 'stop' } };
  }
  if (!s.items.some(i => i.id === askedId)) {
    return { state: s, action: { type: 'ignored', reason: 'unknown-id' } };
  }
  if (s.handled[askedId]) {
    return { state: s, action: { type: 'ignored', reason: 'already-handled' } };
  }
  if (!raw) {
    return { state: s, action: { type: 'ignored', reason: 'empty' } };
  }
  const skipped = SKIP_RE.test(raw);
  const handled = {
    ...s.handled,
    [askedId]: skipped ? ('skipped' as const) : ('answered' as const),
  };
  const next: ReviewState = { ...s, handled };
  next.index = advance(next);
  if (skipped) {
    return { state: next, action: { type: 'skip', txId: askedId } };
  }
  const purpose = cleanPurpose(text);
  if (!purpose) {
    return { state: s, action: { type: 'ignored', reason: 'empty' } };
  }
  return { state: next, action: { type: 'purpose', txId: askedId, purpose } };
}
