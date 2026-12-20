import { useCallback } from 'react';
import { useNav } from '../../navigation/NavContext';

export interface PersonRef {
  id?: string | null;
  name?: string | null;
  txId?: string;
}

/**
 * Tap a name anywhere → that person's page. A payment that only has a raw name (no person yet) opens the
 * draft page with one "Add to People" button. Returns false when there is nothing to open.
 */
export function useOpenPerson() {
  const nav = useNav();
  return useCallback(
    (p: PersonRef): boolean => {
      if (p.id) {
        nav.push('PersonDetail', { id: p.id });
        return true;
      }
      const name = p.name?.trim();
      if (name) {
        nav.push('PersonDetail', { name, txId: p.txId });
        return true;
      }
      return false;
    },
    [nav],
  );
}

/** The name a payment shows for the other side, if any (a linked person, else the raw payee name). */
export function personRefOf(t: {
  id: string;
  person_id: string | null;
  person_name: string | null;
  counterparty_raw: string | null;
}): PersonRef {
  const raw = t.counterparty_raw && !t.counterparty_raw.includes('@') ? t.counterparty_raw : null;
  return { id: t.person_id, name: t.person_name ?? raw, txId: t.id };
}

/** For `<TxnRow onPressName={nameTap(x)} />`: undefined when the payment has no name to open. */
export function useNameTap() {
  const open = useOpenPerson();
  return useCallback(
    (t: Parameters<typeof personRefOf>[0]) => {
      const ref = personRefOf(t);
      return ref.id || ref.name ? () => open(ref) : undefined;
    },
    [open],
  );
}
