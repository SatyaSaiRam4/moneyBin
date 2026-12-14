/**
 * Phase 1A: bank SMS capture — detected bank accounts, "could not read" messages and
 * splitting a joined payment back apart. Part of the Api interface (see Api.ts).
 */
import type {
  Account,
  AccountDecision,
  Direction,
  Transaction,
  UnsureEvent,
  UUID,
} from './types';

export interface SourceSplitResult {
  kept: Transaction;
  created: Transaction;
}

export interface CaptureApi {
  /** Bank accounts found from SMS that we have not asked about yet (ask once). */
  listDetectedAccounts(): Promise<Account[]>;
  /** "Add to my accounts" / "Not my account" / "Decide later". */
  decideAccount(
    id: UUID,
    decision: AccountDecision,
    nickname?: string | null,
  ): Promise<Account>;
  /** Bank messages with an amount but no clear "in" or "out". */
  listUnsureEvents(): Promise<UnsureEvent[]>;
  resolveUnsureEvent(id: UUID, direction: Direction): Promise<Transaction>;
  ignoreUnsureEvent(id: UUID): Promise<void>;
  /** "These are different": take one source out of a joined payment. */
  splitTransactionSource(
    txId: UUID,
    sourceId: UUID,
  ): Promise<SourceSplitResult>;
}
