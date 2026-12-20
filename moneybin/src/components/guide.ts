/** One old-style guide step. Only the text is used now; the emoji is kept so old call sites compile. */
export interface GuideStep {
  glyph: string;
  text: string;
}

/**
 * Old per-screen guide spec. The ⓘ was removed (19 Dec 2026): nothing is drawn or opened; the type only keeps
 * old `<Screen guide=...>` call sites compiling.
 */
export interface GuideSpec {
  key: string;
  title?: string;
  steps?: GuideStep[];
  autoOpen?: boolean;
}
