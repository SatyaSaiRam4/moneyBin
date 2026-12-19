/** Bill line ↔ cart item matching by name words (same rule as the backend compare_bill). Pure. */
const WORD = /[a-z0-9]+/g;
const tokens = (s: string) =>
  new Set((s.toLowerCase().match(WORD) ?? []).filter(w => w.length > 1));

/** Same greedy name matching as the backend's compare_bill. */
export function compareBill(
  cartItems: { id: string; name: string; line_total_paise: number }[],
  billItems: { name: string; amount_paise: number }[],
) {
  const pairs: [number, number, number][] = [];
  cartItems.forEach((c, ci) =>
    billItems.forEach((b, bi) => {
      const ta = tokens(c.name);
      const tb = tokens(b.name);
      if (!ta.size || !tb.size) {
        return;
      }
      let inter = 0;
      ta.forEach(w => {
        if (tb.has(w)) {
          inter += 1;
        }
      });
      const s = inter / (ta.size + tb.size - inter);
      if (s >= 0.34) {
        pairs.push([s, ci, bi]);
      }
    }),
  );
  pairs.sort((a, b) => b[0] - a[0]);
  const usedC = new Set<number>();
  const usedB = new Set<number>();
  const matched = [];
  for (const [, ci, bi] of pairs) {
    if (usedC.has(ci) || usedB.has(bi)) {
      continue;
    }
    usedC.add(ci);
    usedB.add(bi);
    const c = cartItems[ci];
    const b = billItems[bi];
    matched.push({
      cart_item_id: c.id,
      name: c.name,
      bill_name: b.name,
      estimate_paise: c.line_total_paise,
      bill_paise: b.amount_paise,
      difference_paise: b.amount_paise - c.line_total_paise,
    });
  }
  return {
    matched,
    only_in_cart: cartItems
      .filter((_, i) => !usedC.has(i))
      .map(c => ({ cart_item_id: c.id, name: c.name, estimate_paise: c.line_total_paise })),
    only_on_bill: billItems
      .filter((_, i) => !usedB.has(i))
      .map(b => ({ name: b.name, bill_paise: b.amount_paise })),
  };
}
