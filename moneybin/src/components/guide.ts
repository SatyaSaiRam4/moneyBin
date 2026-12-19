import type { StringKey, TFunction } from '../i18n';

/** One old-style guide step. Only the text is used now; the emoji is kept so old call sites compile. */
export interface GuideStep {
  glyph: string;
  text: string;
}

/**
 * What a screen's ⓘ says. Give `key` and the 1–2 short lines come from the translation `tip.<key>`
 * (see src/i18n/parts/ui-tips.ts). If there is no such string, the first two `steps` are used.
 * `title` / `autoOpen` are ignored (kept so old call sites compile; nothing opens by itself any more).
 */
export interface GuideSpec {
  key: string;
  title?: string;
  steps?: GuideStep[];
  autoOpen?: boolean;
}

/** The lines to show in the ⓘ bubble for a guide: at most two, plain words. */
export function guideLines(guide: GuideSpec, t: TFunction): string[] {
  const k = `tip.${guide.key}` as StringKey;
  const v = t(k);
  if (v && v !== k) {
    return v.split('\n').filter(Boolean).slice(0, 2);
  }
  return (guide.steps ?? []).slice(0, 2).map(s => s.text);
}
