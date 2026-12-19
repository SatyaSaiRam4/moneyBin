/**
 * How Maya gets opened. Today: the Home tile, the Ask route alias, "Ask Maya about this payment".
 * Later (wake word / background listening, NOT built yet) a trigger calls `mayaParams` with the
 * words heard after "Maya": with an utterance Maya runs it straight away ("Maya, how much did I
 * spend today?" -> answer, no "How can I help?" first); without one she just starts listening.
 */
export type MayaSource = 'tap' | 'alias' | 'payment' | 'wake' | 'assist' | 'tile' | 'shortcut' | 'notification' | 'appbar';

export interface MayaParams {
  /** Run this immediately (typed or heard). */
  utterance?: string;
  /** Start listening as soon as the screen opens (wake trigger without an utterance). */
  listen?: boolean;
  /** "Ask Maya about this payment". */
  transactionId?: string;
  source?: MayaSource;
  /** Old Ask links: { question } */
  question?: string;
  /** Notification Centre "Ask Maya": the notification id (Maya opens; not yet used to pre-fill). */
  context?: string;
}

// "Maya", "Hey/Hi/OK/Okay/Yo/Hello Maya" and the spellings an Indian accent produces in speech-to-text
// (maaya, mayaa, mayya, maiya, maia, "ma ya"), also Telugu / Hindi script. Same rules as the Kotlin WakePhrase.
const WAKE_RE =
  /^\s*((hey|hi|ok|okay|o|yo|hello|hai|హే|హాయ్|ఓకే|హలో|हे|हाय|ओके|हेलो)[\s,]+)?(maya|maaya|mayaa|maayaa|mayya|maiya|maia|ma\s+ya|మాయ|మాయా|माया)(?![\p{L}\p{M}])[\s,.:!?-]*/iu;

/** True when the text starts with the wake phrase (with or without a command after it). */
export function startsWithWake(text: string): boolean {
  return WAKE_RE.test(text);
}

/** Remove a leading "Maya," from what the wake trigger heard. */
export function stripWakeWord(text: string): string {
  return text.replace(WAKE_RE, '').trim();
}

/** Params for opening Maya from a wake trigger. */
export function mayaParams(heard?: string): MayaParams {
  const utterance = heard ? stripWakeWord(heard) : '';
  return utterance
    ? { utterance, source: 'wake' }
    : { listen: true, source: 'wake' };
}

/** The one utterance to run on open (new `utterance` or legacy `question`). */
export function initialUtterance(p?: MayaParams): string | undefined {
  const u = (p?.utterance ?? p?.question ?? '').trim();
  return u ? stripWakeWord(u) || undefined : undefined;
}
