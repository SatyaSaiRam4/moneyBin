import type {
  Account,
  Budget,
  Category,
  Consent,
  Goal,
  ImportJob,
  Me,
  Obligation,
  Person,
  Recurring,
  Refund,
  Transaction,
  UUID,
} from '../types';
import type { MockPlanningState } from './planning';

/** A settlement / allocation of a transaction amount against an obligation. */
export interface Allocation {
  obligation_id: UUID;
  transaction_id: UUID;
  amount_paise: number;
  /** true when created explicitly via POST /obligations/{id}/settlements. */
  manual: boolean;
}

/** Obligation row as stored (derived fields recomputed by rules.rebuildDerived). */
export interface StoredObligation extends Obligation {
  /** true when auto-created from a loan transaction. */
  auto: boolean;
}

export interface MockDb {
  now: () => Date;
  me: Me;
  accounts: Account[];
  categories: Category[];
  persons: Person[];
  transactions: Transaction[];
  obligations: StoredObligation[];
  allocations: Allocation[];
  budgets: Omit<Budget, 'spent_paise' | 'category_name'>[];
  goals: Goal[];
  recurring: Recurring[];
  refunds: Refund[];
  imports: (ImportJob & { csv: string })[];
  consents: Consent[];
  lastSyncAt: string | null;
  /** event_key -> transaction id, for idempotent /events/batch */
  eventKeys: Record<string, UUID>;
  /** Insights & planning demo state (lazily created by mock/planning.ts). */
  planning?: MockPlanningState;
}
