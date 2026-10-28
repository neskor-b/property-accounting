import type { Result } from '../../domain/result';
import type { OperationFailure } from './failures';
import type {
  AvailableBalanceDto,
  OperationCardDto,
  OperationJournalRowDto,
  BalanceCheckDto,
  OperationJournalRequest,
  OperationAvailableBalancesRequest,
  OperationSourcePeopleRequest,
} from '../../shared/operations/contract';
import type { PageDto } from '../../shared/page';

import type { Holder } from '../../domain/inventory/inventory';
import type { BalanceKey, BalanceSnapshot } from '../../domain/operations/balance-stages';
import type { MovementPrimitive } from '../../domain/operations/movement';
import type {
  OperationDraft,
  OperationLine,
  OperationState,
} from '../../domain/operations/operations';

/** One operation as the journal stores it, draft or posted. The write model, not a screen DTO. */
export type OperationRecord = {
  readonly id: string;
  readonly operationTypeId: string;
  /**
   * The movement primitive resolved from the operation type at read time, so that
   * recomputing deltas (rebuild, delete, update) never re-resolves the configurable
   * type and the domain stays free of type ids.
   */
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  /** In the order they were submitted. */
  readonly basisDocumentIds: readonly string[];
  readonly source: Holder | null;
  readonly destination: Holder | null;
  readonly lines: readonly OperationLine[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** A new journal row; `postedAt` is `null` for a draft. */
export type JournalInsertion = {
  readonly operationId: string;
  readonly draft: OperationDraft;
  readonly createdAt: string;
  readonly postedAt: string | null;
};

/** The full replacement of an existing journal row and its lines. */
export type JournalReplacement = {
  readonly operationId: string;
  readonly draft: OperationDraft;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly postedAt: string | null;
  readonly editedAt: string | null;
};

/**
 * The operations journal, the source of truth. Every method runs inside the caller's transaction;
 * none opens one or catches. A row that must exist but does not is a programming error and throws.
 */
export interface OperationJournal<Transaction> {
  /** `null` — no operation with this id. */
  find(transaction: Transaction, operationId: string): OperationRecord | null;
  insert(transaction: Transaction, insertion: JournalInsertion): OperationRecord;
  replace(transaction: Transaction, replacement: JournalReplacement): OperationRecord;
  delete(transaction: Transaction, operationId: string): void;
  /** Posted operations in posting order: the order replay must follow. */
  readPostedChronologically(transaction: Transaction): OperationRecord[];
  /** Whether another operation's lines take a share launched by this one. */
  isLaunchReferenced(transaction: Transaction, operationId: string): boolean;
  resolvePrimitive(transaction: Transaction, operationTypeId: string): MovementPrimitive;
  /** `null` — the operation is unknown or not posted. */
  findPostedAt(transaction: Transaction, operationId: string): string | null;
  /**
   * The proposed timestamp, or the earliest one after its floor when the clock has not moved past
   * it: the latest `created_at` or `posted_at` in the journal, or the operation's `previous` stamp.
   */
  nextTimestamp(
    transaction: Transaction,
    input:
      | { readonly kind: 'CREATED' | 'POSTED'; readonly proposed: string }
      | { readonly kind: 'UPDATED'; readonly proposed: string; readonly previous: string },
  ): string;
}

/**
 * The `balances` projection, derived from the journal and written only through this port.
 * Every method runs inside the caller's transaction. An absent key reads as quantity zero.
 */
export interface BalanceProjection<Transaction> {
  read(transaction: Transaction, keys: readonly BalanceKey[]): BalanceSnapshot[];
  /** `null` — none of the keys has a stored balance. */
  latestUpdatedAt(transaction: Transaction, keys: readonly BalanceKey[]): string | null;
  write(
    transaction: Transaction,
    input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string },
  ): void;
  /** Replaces only `keys` with their replayed balances; a key absent from `balances` is removed. */
  writeReplayed(
    transaction: Transaction,
    input: {
      readonly keys: readonly BalanceKey[];
      readonly balances: readonly BalanceSnapshot[];
      readonly at: string;
    },
  ): void;
  /** `true` — the stored balances already equalled the rebuilt ones. */
  replaceFromRebuild(
    transaction: Transaction,
    input: { readonly balances: readonly BalanceSnapshot[]; readonly at: string },
  ): boolean;
  matches(transaction: Transaction, balances: readonly BalanceSnapshot[]): boolean;
}

/** Links every pair of an operation's basis documents not yet linked in either direction. */
export interface BasisDocumentLinks<Transaction> {
  /** The pair `(i < j)` is written as `source = documentIds[i]`, `target = documentIds[j]`. */
  linkAll(
    transaction: Transaction,
    input: { readonly documentIds: readonly string[]; readonly at: string },
  ): void;
}

export type ReferenceState = 'MISSING' | 'INACTIVE' | 'ACTIVE';

export type OperationReferenceKind =
  'INVENTORY_ITEM' | 'LOCATION' | 'RESPONSIBLE_PERSON' | 'DOCUMENT';

/** Whether a record an operation points to exists and may still be newly chosen. */
export interface ReferenceStates<Transaction> {
  state(
    transaction: Transaction,
    reference: { readonly kind: OperationReferenceKind; readonly id: string },
  ): ReferenceState;
}

/** Query input shapes, independent of persistence and suitable for normalization. */
export type OperationJournalQuery = OperationJournalRequest;
export type AvailableBalanceQuery = OperationAvailableBalancesRequest;
export type SourcePeopleQuery = OperationSourcePeopleRequest;
/** Reads screens and journal consistency; all expected read failures are typed. */
export interface OperationReader {
  list(
    query: OperationJournalQuery,
  ): Promise<Result<PageDto<OperationJournalRowDto>, OperationFailure>>;
  getCard(operationId: string): Promise<Result<OperationCardDto | null, OperationFailure>>;
  availableBalances(
    query: AvailableBalanceQuery,
  ): Promise<Result<readonly AvailableBalanceDto[], OperationFailure>>;
  sourcePeople(query: SourcePeopleQuery): Promise<Result<readonly string[], OperationFailure>>;
  checkBalances(): Promise<Result<BalanceCheckDto, OperationFailure>>;
}
