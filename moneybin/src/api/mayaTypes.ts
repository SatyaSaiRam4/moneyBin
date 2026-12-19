/** Maya (Backend/API_CONTRACT.md → "Maya"). */
import type { Lang } from '../i18n';
import type { AiCitation, UUID } from './types';

export type MayaActionKind =
  | 'create_cash_transaction'
  | 'correct_transaction'
  | 'link_person'
  | 'create_person'
  | 'add_due';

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

export interface MayaChatRequest {
  text: string;
  conversation_id?: UUID;
  lang: Lang;
  context?: { transaction_id?: UUID };
  /** how sure the phone's recogniser was, and its other guesses (helps with names and amounts) */
  stt?: { confidence?: number; alternatives?: string[] };
}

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
  session_reset: boolean;
  timings: {
    backend_ms: number;
    tool_ms: number;
    llm_ms: number;
    llm_calls: number;
  };
  usage: {
    requests_today: number;
    request_limit: number;
    tokens_today: number;
    token_limit: number;
  };
  disclaimer: string;
}

export interface MayaChanges {
  amount_paise?: number;
  direction?: 'in' | 'out';
  person_name?: string;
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
  ): Promise<MayaAction>;
  mayaCancel(id: UUID): Promise<MayaAction>;
}
