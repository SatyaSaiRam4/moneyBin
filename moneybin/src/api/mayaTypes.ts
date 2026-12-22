/** Maya (Backend/API_CONTRACT.md → "Maya"). */
import type { Lang } from '../i18n';
import type { AiCitation, UUID } from './types';

export type MayaActionKind =
  | 'create_cash_transaction'
  | 'correct_transaction'
  | 'link_person'
  | 'create_person'
  | 'add_due'
  | 'delete_transaction'
  | 'record_repayment';

/** Structured fields of a proposal; the app builds the question in the user's language from these. */
export interface MayaProposalFields {
  amount_paise?: number;
  direction?: 'in' | 'out' | 'receivable' | 'payable';
  person_id?: string | null;
  person_name?: string | null;
  new_person?: boolean;
  purpose?: string | null;
  date?: string | null;
  due_date?: string | null;
  transaction_id?: string;
  was_amount_paise?: number;
  category_name?: string;
  [k: string]: unknown;
}

export interface MayaProposal {
  id: UUID;
  kind: MayaActionKind;
  summary: string;
  fields: MayaProposalFields;
  expires_at: string;
}

export interface MayaAction extends MayaProposal {
  status: 'proposed' | 'done' | 'cancelled' | 'failed';
  result?: {
    transaction_id?: string;
    person_id?: string | null;
    obligation_id?: string;
  } | null;
}

export type MayaFallbackReason =
  | 'unavailable'
  | 'unreachable'
  | 'limit'
  | 'timeout';

/** What the speech recognizer knows. Send it for spoken messages (not for typed ones). */
export interface MayaStt {
  /** 0..1 from SpeechRecognizer EXTRA_CONFIDENCE_SCORES (omit if the phone gives none) */
  confidence?: number;
  /** other hypotheses from EXTRA_RESULTS, best first */
  alternatives?: { text: string; confidence?: number }[];
}

/** The user tapped a choice of an earlier clarification: send the ORIGINAL text again with the choice. */
export interface MayaChoice {
  slot:
    | 'person'
    | 'amount'
    | 'amount_choice'
    | 'direction'
    | 'payment'
    | 'count'
    | 'heard';
  value: unknown;
}

/** The phone's tracking sources (flags + a time only). */
export interface MayaCaptureState {
  sms?: { permitted: boolean; enabled: boolean; last_capture_at: string | null };
  payments?: { permitted: boolean; enabled: boolean; last_capture_at: string | null };
  email?: { permitted: boolean; enabled: boolean; last_capture_at: string | null };
}

export interface MayaChatRequest {
  text: string;
  conversation_id?: UUID;
  lang: Lang;
  context?: { transaction_id?: UUID };
  /** a fresh id per user turn (8-64 chars); a spoken "yes" must come from a different turn than the card */
  client_turn_id?: string;
  stt?: MayaStt;
  choice?: MayaChoice;
  /** what the phone says about SMS / payment-app / email tracking (the server cannot see permissions) */
  capture_state?: MayaCaptureState;
}

export interface MayaClarification {
  slot: string;
  /** tappable choices; `value` goes back in `choice.value` */
  choices: { label: string; value: unknown }[];
}

/** An action for the app itself (language, privacy, stop). */
export type MayaCommand =
  | { type: 'language'; lang: Lang }
  | { type: 'privacy'; on: boolean }
  | { type: 'stop' };

export type MayaPlan = 'free' | 'premium';

export interface MayaChatResponse {
  conversation_id: UUID;
  message_id: UUID | null;
  reply: string;
  lang: Lang;
  citations: AiCitation[];
  proposals: MayaProposal[];
  navigate?: { screen: string; params?: Record<string, unknown> } | null;
  tools_used: string[];
  fallback?: { reason: MayaFallbackReason; offline_commands: string[] } | null;
  /** ask ONE short question; show `choices` as buttons (never guess) */
  clarification?: MayaClarification | null;
  /** fast = answered without the AI model, local = simple command, llm = model, clarify = a question back */
  route?: 'fast' | 'local' | 'llm' | 'clarify';
  intent?: string;
  command?: MayaCommand | null;
  model?: string | null;
  session_reset: boolean;
  timings: {
    backend_ms: number;
    tool_ms: number;
    llm_ms: number;
    llm_calls: number;
    nlu_ms?: number;
    total_ms?: number;
  };
  usage: MayaUsage;
  disclaimer: string;
}

export interface MayaUsage {
  requests_today: number;
  request_limit: number;
  tokens_today: number;
  token_limit: number;
  plan?: MayaPlan;
  requests_remaining?: number;
  tokens_remaining?: number;
}

/** How a card was confirmed. A spoken "yes" is never trusted on its own: see docs/MAYA.md. */
export interface MayaConfirmMeta {
  source?: 'tap' | 'voice';
  /** unique per user turn, different from the turn that made the card */
  clientTurnId?: string;
  /** voice only: ms since Maya's own speech ended (omit if she was not speaking) */
  mayaSpeechEndedMsAgo?: number;
  sttConfidence?: number;
}

export interface MayaChanges {
  amount_paise?: number;
  direction?: 'in' | 'out';
  person_name?: string;
  /** "Is it Shekar Ad?" -> that existing person (one of `fields.person_choices`) */
  person_id?: string;
  purpose?: string;
  date?: string;
  due_date?: string;
}

export interface MayaWarmup {
  status: string;
  ai_available: boolean;
  provider: string;
  model: string | null;
  db_ms: number;
}

export interface MayaApi {
  /** Wake the server (Render free plan sleeps). No login needed. */
  mayaWarmup(): Promise<MayaWarmup>;
  mayaChat(body: MayaChatRequest): Promise<MayaChatResponse>;
  /** A proposal from a command understood on the phone (no AI). */
  mayaPropose(body: {
    kind: 'create_cash_transaction' | 'add_due' | 'create_person';
    args: Record<string, unknown>;
    conversation_id?: UUID;
  }): Promise<MayaAction>;
  mayaConfirm(
    id: UUID,
    idempotencyKey: string,
    changes?: MayaChanges,
    meta?: MayaConfirmMeta,
  ): Promise<MayaAction>;
  mayaCancel(id: UUID): Promise<MayaAction>;
  /** plan ('free' | 'premium') and the remaining Maya quota */
  mayaUsage(): Promise<MayaUsage>;
}
