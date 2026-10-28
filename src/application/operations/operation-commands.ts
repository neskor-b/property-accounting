import type { BalanceDelta } from '../../domain/inventory/inventory';
import { calculateDeltas } from '../../domain/operations/accounting';
import {
  affectedBalanceKeys,
  applyBalanceStages,
  historicalOperationDeltas,
  inconsistentJournal,
  invertDeltas,
  replayPostedOperations,
} from '../../domain/operations/balance-stages';
import type { MovementPrimitive } from '../../domain/operations/movement';
import type { OperationDraft } from '../../domain/operations/operations';
import { err, ok, type Result } from '../../domain/result';
import type { DocumentTypeQuery } from '../document-types/ports';
import type { BalanceCheckDto } from '../../shared/operations/contract';
import type { OperationTypeQuery } from '../operation-types/ports';
import type { TransactionRunner } from '../transaction-runner';
import { storageFailure } from '../storage-failure';
import type { OperationFailure } from './failures';
import { checkOperationReferences } from './operation-references';
import type {
  BalanceProjection,
  OperationJournal,
  OperationRecord,
  ReferenceStates,
} from './ports';

/** A draft bound to its operation id and the balance effect it will have once stored. */
type PreparedOperation = {
  readonly operationId: string;
  readonly draft: OperationDraft;
  readonly deltas: readonly BalanceDelta[];
};

function operationNotFound(operationId: string): OperationFailure {
  return { code: 'OPERATION_NOT_FOUND', message: 'Операцію не знайдено', operationId };
}

function operationNotPosted(operationId: string): OperationFailure {
  return { code: 'OPERATION_NOT_POSTED', message: 'Операція не є проведеною', operationId };
}

function operationNotDraft(operationId: string): OperationFailure {
  return { code: 'OPERATION_NOT_DRAFT', message: 'Операція не є чернеткою', operationId };
}

/**
 * A stored draft never produced a balance effect, so its deltas are empty. Only a posted
 * operation is handed to the domain for recomputation, mirroring the draft decision of `prepare`.
 */
function movementDeltas(operation: OperationRecord): Result<BalanceDelta[], OperationFailure> {
  return operation.state === 'DRAFT' ? ok([]) : historicalOperationDeltas(operation);
}

function draftOf(operation: OperationRecord): OperationDraft {
  return {
    operationTypeId: operation.operationTypeId,
    state: operation.state,
    operationDate: operation.operationDate,
    note: operation.note,
    documentId: operation.documentId,
    source: operation.source,
    destination: operation.destination,
    lines: [...operation.lines],
  };
}

function replacementPreview(input: {
  readonly prepared: PreparedOperation;
  readonly previous: OperationRecord;
  readonly updatedAt: string;
  readonly primitive: MovementPrimitive;
  readonly editedAt: string | null;
}): OperationRecord {
  const { prepared, previous, updatedAt, primitive, editedAt } = input;
  return {
    id: prepared.operationId,
    operationTypeId: prepared.draft.operationTypeId,
    primitive,
    state: prepared.draft.state,
    operationDate: prepared.draft.operationDate,
    note: prepared.draft.note,
    documentId: prepared.draft.documentId,
    source: prepared.draft.source,
    destination: prepared.draft.destination,
    lines: prepared.draft.lines,
    editedAt,
    createdAt: previous.createdAt,
    updatedAt,
  };
}

/**
 * Tier 1 accounting core of the operations journal. Each public method is one business operation
 * in one transaction: the operation type, basis document and service date are checked, then the
 * references (decision 52), then the journal row and the `balances` projection change together.
 * A returned failure leaves nothing written; a storage error rolls back and becomes
 * `STORAGE_FAILURE`; any other thrown error rolls back and propagates as a programming error.
 */
export class OperationCommands<Transaction> {
  private readonly transactions: TransactionRunner<Transaction>;
  private readonly journal: OperationJournal<Transaction>;
  private readonly balances: BalanceProjection<Transaction>;
  private readonly references: ReferenceStates<Transaction>;
  private readonly operationTypes: OperationTypeQuery;
  private readonly documentTypes: DocumentTypeQuery;
  private readonly system: {
    readonly createId: () => string;
    readonly now: () => string;
    readonly today: () => string;
  };

  /** `system.today` is the local calendar date `YYYY-MM-DD`; `system.now` an ISO timestamp. */
  public constructor(dependencies: {
    readonly transactions: TransactionRunner<Transaction>;
    readonly journal: OperationJournal<Transaction>;
    readonly balances: BalanceProjection<Transaction>;
    readonly references: ReferenceStates<Transaction>;
    readonly operationTypes: OperationTypeQuery;
    readonly documentTypes: DocumentTypeQuery;
    readonly system: {
      readonly createId: () => string;
      readonly now: () => string;
      readonly today: () => string;
    };
  }) {
    this.transactions = dependencies.transactions;
    this.journal = dependencies.journal;
    this.balances = dependencies.balances;
    this.references = dependencies.references;
    this.operationTypes = dependencies.operationTypes;
    this.documentTypes = dependencies.documentTypes;
    this.system = dependencies.system;
  }

  /** Stores a new draft, or a posted operation together with its balance effect. */
  public post(draft: OperationDraft): Promise<Result<OperationRecord, OperationFailure>> {
    return this.run((transaction) => this.postWithin(transaction, draft));
  }

  /**
   * `post` inside a transaction the caller owns, for a business operation that posts several
   * operations at once. A returned failure does not roll the transaction back; the caller does.
   */
  public postWithin(
    transaction: Transaction,
    draft: OperationDraft,
  ): Result<OperationRecord, OperationFailure> {
    const operationId = this.system.createId();
    const deltas = this.prepare(operationId, draft);
    if (!deltas.ok) return deltas;
    return this.postInTransaction(transaction, { operationId, draft, deltas: deltas.value });
  }

  /**
   * Replaces an operation, draft or posted, and moves the balances from its old effect to the new
   * one. Refuses when the replayed journal would go negative anywhere, not only at the edited keys.
   */
  public update(
    operationId: string,
    draft: OperationDraft,
  ): Promise<Result<OperationRecord, OperationFailure>> {
    return this.run((transaction) => {
      const deltas = this.prepare(operationId, draft);
      if (!deltas.ok) return deltas;
      return this.updateInTransaction(transaction, { operationId, draft, deltas: deltas.value });
    });
  }

  /** Deletes a posted operation and reverses its effect; refuses one whose launch is referenced. */
  public deletePosted(operationId: string): Promise<Result<void, OperationFailure>> {
    return this.run((transaction) => this.deleteInTransaction(transaction, operationId));
  }

  /** Deletes a draft; it never had a balance effect. */
  public deleteDraft(operationId: string): Promise<Result<void, OperationFailure>> {
    return this.run((transaction) => this.deleteDraftInTransaction(transaction, operationId));
  }

  /**
   * Sets the basis document of an existing operation, keeping its stored effect. The type and
   * basis checks of `update` do not apply; the references are rechecked.
   */
  public setBasisDocument(input: {
    readonly operationId: string;
    readonly documentId: string;
  }): Promise<Result<OperationRecord, OperationFailure>> {
    return this.run((transaction) => {
      const previous = this.journal.find(transaction, input.operationId);
      if (!previous) return err(operationNotFound(input.operationId));
      const draft = { ...draftOf(previous), documentId: input.documentId };
      const deltas = movementDeltas(previous);
      if (!deltas.ok) return deltas;
      return this.updateInTransaction(transaction, {
        operationId: input.operationId,
        draft,
        deltas: deltas.value,
      });
    });
  }

  /**
   * Replaces `balances` with a full replay of the posted journal. `wasConsistent` says whether the
   * stored balances already equalled the replay.
   */
  public rebuildBalances(): Promise<Result<BalanceCheckDto, OperationFailure>> {
    return this.run((transaction) => this.rebuildInTransaction(transaction));
  }

  private run<Value>(
    work: (transaction: Transaction) => Result<Value, OperationFailure>,
  ): Promise<Result<Value, OperationFailure>> {
    return this.transactions.run<Value, OperationFailure>({
      persistenceFailure: storageFailure,
      work,
    });
  }

  /**
   * A draft is validated but produces no deltas. Only a posted operation is handed to the domain
   * for a balance effect.
   */
  private prepare(
    operationId: string,
    draft: OperationDraft,
  ): Result<readonly BalanceDelta[], OperationFailure> {
    const operationType = this.operationTypes.find(draft.operationTypeId);
    if (!operationType.ok) {
      return operationType;
    }

    if (draft.state === 'DRAFT') {
      return ok([]);
    }

    if (
      operationType.value.basisDocuments.some((rule) => rule.required) &&
      draft.documentId === null
    ) {
      return err({
        code: 'BASIS_DOCUMENT_REQUIRED',
        message: 'Для проведення операції потрібен документ-підстава',
        operationTypeId: draft.operationTypeId,
      });
    }

    if (draft.documentId !== null) {
      const documentType = this.documentTypes.findByDocument(draft.documentId);
      if (!documentType.ok) {
        return documentType;
      }
      if (!documentType.value.causesMovement) {
        return err({
          code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
          message: 'Для цього типу документа вимкнено можливість бути підставою операції',
          documentTypeId: documentType.value.id,
        });
      }
      if (
        !operationType.value.basisDocuments.some(
          (rule) => rule.documentTypeId === documentType.value.id,
        )
      ) {
        return err({
          code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
          message: 'Цей тип документа не є допустимою підставою для цього типу операції',
          operationTypeId: draft.operationTypeId,
          documentTypeId: documentType.value.id,
        });
      }
    }

    // The date is checked here, not in `calculateDeltas`, so that rebuilding
    // the journal never depends on what «today» is.
    if (
      operationType.value.primitive === 'COMMISSION' &&
      draft.operationDate > this.system.today()
    ) {
      return err({
        code: 'SERVICE_DATE_IN_FUTURE',
        message: 'Дата введення в експлуатацію не може бути пізніше сьогодні',
        operationTypeId: draft.operationTypeId,
      });
    }

    return calculateDeltas({
      operationId,
      primitive: operationType.value.primitive,
      operationDate: draft.operationDate,
      source: draft.source,
      destination: draft.destination,
      lines: draft.lines,
    });
  }

  private checkReferences(
    transaction: Transaction,
    input: { readonly draft: OperationDraft; readonly previous: OperationRecord | null },
  ): Result<void, OperationFailure> {
    return checkOperationReferences({
      state: (reference) => this.references.state(transaction, reference),
      draft: input.draft,
      previous: input.previous,
    });
  }

  private postInTransaction(
    transaction: Transaction,
    prepared: PreparedOperation,
  ): Result<OperationRecord, OperationFailure> {
    const referenceValidation = this.checkReferences(transaction, {
      draft: prepared.draft,
      previous: null,
    });
    if (!referenceValidation.ok) {
      return referenceValidation;
    }

    const balanceKeys = affectedBalanceKeys([prepared.deltas]);
    const currentBalances = this.balances.read(transaction, balanceKeys);
    const appliedBalances = applyBalanceStages(currentBalances, [prepared.deltas]);
    if (!appliedBalances.ok) {
      return appliedBalances;
    }

    const createdAt = this.journal.nextTimestamp(transaction, {
      kind: 'CREATED',
      proposed: this.system.now(),
    });
    const operation = this.journal.insert(transaction, {
      operationId: prepared.operationId,
      draft: prepared.draft,
      createdAt,
      postedAt:
        prepared.draft.state === 'POSTED'
          ? this.journal.nextTimestamp(transaction, { kind: 'POSTED', proposed: createdAt })
          : null,
    });
    this.balances.write(transaction, { balances: appliedBalances.value, at: createdAt });
    return ok(operation);
  }

  private updateInTransaction(
    transaction: Transaction,
    prepared: PreparedOperation,
  ): Result<OperationRecord, OperationFailure> {
    const { operationId, draft } = prepared;
    const previous = this.journal.find(transaction, operationId);
    if (!previous) {
      return err(operationNotFound(operationId));
    }

    const referenceValidation = this.checkReferences(transaction, { draft, previous });
    if (!referenceValidation.ok) {
      return referenceValidation;
    }
    const previousDeltas = movementDeltas(previous);
    if (!previousDeltas.ok) {
      return err(inconsistentJournal(operationId));
    }

    const stages = [invertDeltas(previousDeltas.value), prepared.deltas];
    const balanceKeys = affectedBalanceKeys(stages);
    const currentBalances = this.balances.read(transaction, balanceKeys);
    const appliedBalances = applyBalanceStages(currentBalances, stages);
    if (!appliedBalances.ok) {
      return appliedBalances;
    }

    const timestamp = this.journal.nextTimestamp(transaction, {
      kind: 'UPDATED',
      proposed: this.system.now(),
      previous: previous.updatedAt,
    });
    const editedAt = previous.state === 'POSTED' ? timestamp : previous.editedAt;
    const primitive = this.journal.resolvePrimitive(transaction, draft.operationTypeId);
    const prospectiveJournal = this.journal.readPostedChronologically(transaction);
    const previousJournalIndex = prospectiveJournal.findIndex(
      (operation) => operation.id === operationId,
    );
    const prospectiveReplacement = replacementPreview({
      prepared,
      previous,
      updatedAt: timestamp,
      primitive,
      editedAt,
    });
    if (previousJournalIndex >= 0) {
      prospectiveJournal.splice(
        previousJournalIndex,
        1,
        ...(draft.state === 'POSTED' ? [prospectiveReplacement] : []),
      );
    } else if (draft.state === 'POSTED') {
      prospectiveJournal.push(prospectiveReplacement);
    }
    const replayedJournal = replayPostedOperations(prospectiveJournal);
    if (!replayedJournal.ok) {
      return replayedJournal;
    }
    const replacement = this.journal.replace(transaction, {
      operationId,
      draft,
      createdAt: previous.createdAt,
      updatedAt: timestamp,
      postedAt: this.postingTimestampForReplacement(transaction, {
        previous,
        draft,
        updatedAt: timestamp,
      }),
      editedAt,
    });
    this.balances.writeReplayed(transaction, {
      keys: balanceKeys,
      balances: replayedJournal.value,
      at: timestamp,
    });
    return ok(replacement);
  }

  private deleteDraftInTransaction(
    transaction: Transaction,
    operationId: string,
  ): Result<void, OperationFailure> {
    const operation = this.journal.find(transaction, operationId);
    if (!operation) {
      return err(operationNotFound(operationId));
    }
    if (operation.state !== 'DRAFT') {
      return err(operationNotDraft(operationId));
    }
    this.journal.delete(transaction, operationId);
    return ok(undefined);
  }

  private postingTimestampForReplacement(
    transaction: Transaction,
    input: {
      readonly previous: OperationRecord;
      readonly draft: OperationDraft;
      readonly updatedAt: string;
    },
  ): string | null {
    if (input.draft.state === 'DRAFT') {
      return null;
    }
    if (input.previous.state === 'POSTED') {
      const existingPostedAt = this.journal.findPostedAt(transaction, input.previous.id);
      if (existingPostedAt === null) {
        throw new Error('Posted operation has no posting timestamp');
      }
      return existingPostedAt;
    }
    return this.journal.nextTimestamp(transaction, { kind: 'POSTED', proposed: input.updatedAt });
  }

  private deleteInTransaction(
    transaction: Transaction,
    operationId: string,
  ): Result<void, OperationFailure> {
    const operation = this.journal.find(transaction, operationId);
    if (!operation) {
      return err(operationNotFound(operationId));
    }
    if (operation.state !== 'POSTED') {
      return err(operationNotPosted(operationId));
    }

    // Lines of other operations take shares launched by this one; the journal
    // would no longer replay without it, so say so instead of failing on the
    // foreign key.
    if (this.journal.isLaunchReferenced(transaction, operationId)) {
      return err(inconsistentJournal(operationId));
    }
    const currentDeltas = movementDeltas(operation);
    if (!currentDeltas.ok) {
      return err(inconsistentJournal(operationId));
    }
    const reversal = invertDeltas(currentDeltas.value);
    const balanceKeys = affectedBalanceKeys([reversal]);
    const currentBalances = this.balances.read(transaction, balanceKeys);
    const latestBalanceUpdatedAt = this.balances.latestUpdatedAt(transaction, balanceKeys);
    const reversedBalances = applyBalanceStages(currentBalances, [reversal]);
    if (!reversedBalances.ok) {
      return reversedBalances;
    }
    const remainingOperations = this.journal
      .readPostedChronologically(transaction)
      .filter((postedOperation) => postedOperation.id !== operationId);
    const remainingJournal = replayPostedOperations(remainingOperations);
    if (!remainingJournal.ok) {
      return remainingJournal;
    }

    this.journal.delete(transaction, operationId);
    const previousMutationAt =
      latestBalanceUpdatedAt === null || operation.updatedAt > latestBalanceUpdatedAt
        ? operation.updatedAt
        : latestBalanceUpdatedAt;
    const deletionTimestamp = this.journal.nextTimestamp(transaction, {
      kind: 'UPDATED',
      proposed: this.system.now(),
      previous: previousMutationAt,
    });
    this.balances.writeReplayed(transaction, {
      keys: balanceKeys,
      balances: remainingJournal.value,
      at: deletionTimestamp,
    });
    return ok(undefined);
  }

  private rebuildInTransaction(
    transaction: Transaction,
  ): Result<BalanceCheckDto, OperationFailure> {
    const operations = this.journal.readPostedChronologically(transaction);
    const replayedBalances = replayPostedOperations(operations);
    if (!replayedBalances.ok) {
      return replayedBalances;
    }
    const wasConsistent = this.balances.replaceFromRebuild(transaction, {
      balances: replayedBalances.value,
      at: this.system.now(),
    });
    return ok({
      wasConsistent,
      operationCount: operations.length,
      balanceCount: replayedBalances.value.length,
    });
  }
}
