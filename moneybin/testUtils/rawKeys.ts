/** Audit helpers: every string a person sees or hears, and the ones that are raw i18n keys. */
import type ReactTestRenderer from 'react-test-renderer';

/** A raw i18n key: lowercase segment, a dot, a word (not "1.5", not an e-mail, not a file name). */
export const RAW_KEY =
  /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)*\.[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)*$/;
const NOT_KEYS = /\.(png|jpe?g|pdf|csv|xlsx|com|in|app|org|net|json)$/i;

/** Every string a person sees (Text) or hears (accessibility labels, placeholders). */
export function visibleStrings(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  const out: string[] = [];
  tree.root.findAll(() => true).forEach(n => {
    if ((n.type as unknown) === 'Text') {
      [n.props.children]
        .flat(Infinity)
        .forEach((c: unknown) => typeof c === 'string' && out.push(c));
    }
    if (typeof n.type === 'string') {
      for (const p of ['accessibilityLabel', 'placeholder', 'accessibilityHint']) {
        if (typeof n.props[p] === 'string') {
          out.push(n.props[p]);
        }
      }
    }
  });
  return out.map(s => s.trim()).filter(Boolean);
}

export const rawKeys = (tree: ReactTestRenderer.ReactTestRenderer) =>
  visibleStrings(tree).filter(s => RAW_KEY.test(s) && !NOT_KEYS.test(s));

