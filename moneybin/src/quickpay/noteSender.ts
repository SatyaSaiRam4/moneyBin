/**
 * Sends the "what was it for?" notes typed on a notification. They are kept on the phone first (native,
 * encrypted); this sends them with the app's API client and tells the notification how it went:
 *   sent  → "Noted: Food ✓"        (server has it; forgotten on the phone)
 *   saved → "Saved on this phone"  (offline, or the payment is not uploaded yet: the note rides with the
 *                                   event upload, or is retried the next time the app runs)
 * Never logs words or amounts.
 */
import type { Api } from '../api/Api';
import { ApiError } from '../api/client';
import type { PaymentNoteResult } from '../api/quickpayTypes';
import { translate, type Lang, type StringKey } from '../i18n';
import type { PendingName, PendingNote } from '../native/quickPay';
import { parseNamePurpose } from './cardLogic';

export interface NoteNative {
  pendingNotes(): Promise<PendingNote[]>;
  noteResult(
    key: string,
    status: 'sent' | 'saved',
    label?: string | null,
  ): Promise<void>;
  answered(key: string): Promise<void>;
}

/** What to call the saved purpose: the category, a translated quick-pick, or the user's own words. */
export function noteLabel(r: PaymentNoteResult, lang: Lang): string {
  if (r.category_name) {
    return r.category_name;
  }
  if (r.quick_pick) {
    return translate(lang, `purpose.${r.purpose}` as StringKey);
  }
  return r.purpose;
}

export interface SendSummary {
  sent: number;
  kept: number;
  dropped: number;
}

export async function sendPendingNotes(
  api: Pick<Api, 'postPaymentNote'>,
  native: NoteNative,
  lang: Lang,
  /** true = the app is just running: no notification changes except removing a finished question */
  quiet = false,
): Promise<SendSummary> {
  const out: SendSummary = { sent: 0, kept: 0, dropped: 0 };
  const notes = await native.pendingNotes();
  for (const n of notes) {
    try {
      const r = await api.postPaymentNote({
        event_key: n.key,
        text: n.text,
        lang,
      });
      if (quiet) {
        await native.answered(n.key);
      } else {
        await native.noteResult(n.key, 'sent', noteLabel(r, lang) || n.text);
      }
      out.sent += 1;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 400 || status === 422) {
        // the server will never take these words: stop retrying, take the question off the shade
        await native.answered(n.key);
        out.dropped += 1;
      } else {
        // offline, signed out, or not uploaded yet (404): the note stays on the phone
        if (!quiet) {
          await native.noteResult(n.key, 'saved');
        }
        out.kept += 1;
      }
    }
  }
  return out;
}

export interface NameNative {
  pendingNames(): Promise<PendingName[]>;
  nameResult(
    key: string,
    status: 'sent' | 'saved',
    label?: string | null,
  ): Promise<void>;
  answered(key: string): Promise<void>;
}

/**
 * Sends the names given on a payment notification (typed, picked from contacts, or confirmed offline with Maya).
 * Kept on the phone first; the server links the payment to that person. sent → one line "Got ₹500 · Munawar ✓";
 * offline / signed out / not uploaded yet → stays on the phone and is retried (it also rides with the event upload).
 */
export async function sendPendingNames(
  api: Pick<Api, 'postPaymentName'>,
  native: NameNative,
): Promise<SendSummary> {
  const out: SendSummary = { sent: 0, kept: 0, dropped: 0 };
  for (const n of await native.pendingNames()) {
    // a contact pick (phone) is sent as it is; typed / spoken words are reduced to the person's name
    const parsed = n.phone ? null : parseNamePurpose(n.name);
    if (parsed && parsed.error) {
      await native.answered(n.key); // not a name: never sent as one
      out.dropped += 1;
      continue;
    }
    const name = parsed ? parsed.name : n.name;
    try {
      const r = await api.postPaymentName({
        event_key: n.key,
        name,
        phone: n.phone,
      });
      await native.nameResult(n.key, 'sent', r.person_name || name);
      out.sent += 1;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 400 || status === 422) {
        await native.answered(n.key); // the server will never take it
        out.dropped += 1;
      } else {
        out.kept += 1; // offline, signed out, not uploaded yet (404): stays on the phone
      }
    }
  }
  return out;
}
