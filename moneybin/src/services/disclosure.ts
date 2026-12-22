/**
 * Play "prominent disclosure": before Android's SMS dialog or the Notification-access page opens, the user sees
 * a plain sheet saying what is read and what is saved to their account, and can say "Not now".
 * The sheet itself is `DisclosureHost` (rendered once at the app root); without it (tests) the answer is yes.
 */
export type DisclosureKind = 'sms' | 'access';
type Asker = (kind: DisclosureKind) => Promise<boolean>;

let asker: Asker | null = null;

export function setDisclosureAsker(a: Asker | null): void {
  asker = a;
}

export async function askDisclosure(kind: DisclosureKind): Promise<boolean> {
  return asker ? asker(kind) : true;
}
