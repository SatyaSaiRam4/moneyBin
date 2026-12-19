/**
 * Narrow placeholder interface between Maya and Smart Cart voice commands.
 *
 * `src/utils/shoppingVoice.ts` is being built in parallel (Shopping agent) and is not on main yet.
 * When it lands it should call `registerShoppingVoice({ parse, run })` once (e.g. from its module or
 * from App start-up). Until then Maya recognises a few obvious cart phrases itself and simply opens
 * Smart Cart, so the user is never stuck.
 *
 * Cart edits are low-risk: they run directly with Undo (no confirmation card).
 */

export interface ShoppingCommand {
  /** What the user wants: add/remove an item, hear the total, or just open the cart. */
  op: 'add' | 'remove' | 'total' | 'open' | 'other';
  item?: string;
  quantity?: number;
  /** Raw (normalised) text, so the real parser can re-read it. */
  text: string;
}

export interface ShoppingResult {
  /** Short sentence for Maya to show and speak. */
  reply: string;
  /** Present when the change can be undone (Maya shows an Undo button). */
  undo?: () => Promise<void> | void;
}

export interface ShoppingVoiceHandler {
  parse(text: string): ShoppingCommand | null;
  run(cmd: ShoppingCommand): Promise<ShoppingResult>;
}

let handler: ShoppingVoiceHandler | null = null;

export function registerShoppingVoice(h: ShoppingVoiceHandler | null): void {
  handler = h;
}

export function shoppingVoiceAvailable(): boolean {
  return handler !== null;
}

const ADD_RE =
  /\b(?:add|put)\s+(?:(\d+)\s+)?([a-z ]{2,30}?)\s+(?:to|in|into)\s+(?:the\s+|my\s+)?(?:cart|shopping list|list)\b/;
const REMOVE_RE =
  /\b(?:remove|delete|take out)\s+([a-z ]{2,30}?)\s+from\s+(?:the\s+|my\s+)?(?:cart|shopping list|list)\b/;
const TOTAL_RE =
  /\b(cart total|total in (?:the |my )?cart|cart lo entha|cart mein kitna)\b|కార్ట్ మొత్తం|कार्ट का टोटल/;

/** Parse a cart command: the registered Smart Cart parser first, then a few safe fallbacks. */
export function parseShoppingCommand(text: string): ShoppingCommand | null {
  if (handler) {
    const real = handler.parse(text);
    if (real) {
      return real;
    }
  }
  let m = text.match(ADD_RE);
  if (m) {
    return {
      op: 'add',
      item: m[2].trim(),
      quantity: m[1] ? Number(m[1]) : undefined,
      text,
    };
  }
  m = text.match(REMOVE_RE);
  if (m) {
    return { op: 'remove', item: m[1].trim(), text };
  }
  if (TOTAL_RE.test(text)) {
    return { op: 'total', text };
  }
  return null;
}

/** Run a cart command, or null when Smart Cart voice isn't installed (caller opens Smart Cart). */
export async function runShoppingCommand(
  cmd: ShoppingCommand,
): Promise<ShoppingResult | null> {
  return handler ? handler.run(cmd) : null;
}
