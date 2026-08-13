import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  AppError,
  BalanceCheckDto,
  BalanceRebuildRepository,
  OperationDto,
  OperationRepository,
  PersistOperationInput,
  ReplaceOperationInput,
} from '../../application/ports/operation-repository';
import {
  affectedBalanceKeys,
  applyBalanceStages,
  invertDeltas,
  replayPostedOperations,
} from '../../application/use-cases/operations/operation-balance-policy';
import { calculateDeltas } from '../../domain/accounting';
import type { Holder } from '../../domain/inventory';
import type { OperationDraft } from '../../domain/operations';
import { err, ok, type Result } from '../../domain/result';
import { SqliteBalanceStore } from './sqlite-balance-store';
import { SqliteOperationJournal } from './sqlite-operation-journal';

type RepositorySystem = {
  readonly createId: () => string;
  readonly now: () => string;
};

type ReferenceTable =
  | 'inventory_items'
  | 'locations'
  | 'responsible_people'
  | 'documents';

const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

function operationDraftOf(operation: OperationDto): OperationDraft {
  return {
    kind: operation.kind,
    state: operation.state,
    operationDate: operation.operationDate,
    note: operation.note,
    documentId: operation.documentId,
    source: operation.source,
    destination: operation.destination,
    lines: [...operation.lines],
  };
}

function replacementPreview(
  input: ReplaceOperationInput,
  previous: OperationDto,
  updatedAt: string,
): OperationDto {
  return {
    id: input.operationId,
    kind: input.draft.kind,
    state: input.draft.state,
    operationDate: input.draft.operationDate,
    note: input.draft.note,
    documentId: input.draft.documentId,
    source: input.draft.source,
    destination: input.draft.destination,
    lines: input.draft.lines,
    createdAt: previous.createdAt,
    updatedAt,
  };
}

function referenceNotFound(
  referenceType: Extract<AppError, { code: 'REFERENCE_NOT_FOUND' }>['referenceType'],
  referenceId: string,
): AppError {
  return {
    code: 'REFERENCE_NOT_FOUND',
    message: 'Пов’язаний запис не знайдено',
    referenceType,
    referenceId,
  };
}

function storageFailure(): AppError {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function operationNotFound(operationId: string): AppError {
  return {
    code: 'OPERATION_NOT_FOUND',
    message: 'Операцію не знайдено',
    operationId,
  };
}

function operationNotPosted(operationId: string): AppError {
  return {
    code: 'OPERATION_NOT_POSTED',
    message: 'Операція не є проведеною',
    operationId,
  };
}

function inconsistentJournal(operationId: string): AppError {
  return {
    code: 'INCONSISTENT_JOURNAL',
    message: 'Журнал операцій неможливо відтворити без від’ємного залишку',
    operationId,
  };
}

export class SqliteOperationRepository
  implements OperationRepository, BalanceRebuildRepository
{
  private readonly journal: SqliteOperationJournal;
  private readonly balanceStore: SqliteBalanceStore;

  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: RepositorySystem = defaultSystem,
  ) {
    this.journal = new SqliteOperationJournal(sqlite, system.createId);
    this.balanceStore = new SqliteBalanceStore(sqlite);
  }

  public async post(
    input: PersistOperationInput,
  ): Promise<Result<OperationDto, AppError>> {
    try {
      const postImmediately = this.sqlite.transaction(() =>
        this.postInTransaction(input),
      );
      return postImmediately.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async update(
    input: ReplaceOperationInput,
  ): Promise<Result<OperationDto, AppError>> {
    try {
      const updateImmediately = this.sqlite.transaction(() =>
        this.updateInTransaction(input),
      );
      return updateImmediately.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async deletePosted(
    operationId: string,
  ): Promise<Result<void, AppError>> {
    try {
      const deleteImmediately = this.sqlite.transaction(() =>
        this.deleteInTransaction(operationId),
      );
      return deleteImmediately.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>> {
    try {
      const updateImmediately = this.sqlite.transaction(() => {
        const previous = this.journal.find(operationId);
        if (!previous) return err(operationNotFound(operationId));
        const draft = { ...operationDraftOf(previous), documentId };
        const deltas = calculateDeltas(draft);
        if (!deltas.ok) return deltas;
        return this.updateInTransaction({ operationId, draft, deltas: deltas.value });
      });
      return updateImmediately.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async rebuildBalances(): Promise<Result<BalanceCheckDto, AppError>> {
    try {
      const rebuildImmediately = this.sqlite.transaction(() =>
        this.rebuildInTransaction(),
      );
      return rebuildImmediately.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  private postInTransaction(
    input: PersistOperationInput,
  ): Result<OperationDto, AppError> {
    const referenceValidation = this.validateReferences(input.draft);
    if (!referenceValidation.ok) {
      return referenceValidation;
    }

    const balanceKeys = affectedBalanceKeys([input.deltas]);
    const currentBalances = this.balanceStore.read(balanceKeys);
    const appliedBalances = applyBalanceStages(currentBalances, [input.deltas]);
    if (!appliedBalances.ok) {
      return appliedBalances;
    }

    const timestamp = this.journal.nextCreatedAt(this.system.now());
    const operation = this.journal.insert(
      this.system.createId(),
      input,
      timestamp,
    );
    this.balanceStore.write(appliedBalances.value, timestamp);
    return ok(operation);
  }

  private updateInTransaction(
    input: ReplaceOperationInput,
  ): Result<OperationDto, AppError> {
    const previous = this.journal.find(input.operationId);
    if (!previous) {
      return err(operationNotFound(input.operationId));
    }
    if (previous.state !== 'POSTED') {
      return err(operationNotPosted(input.operationId));
    }

    const referenceValidation = this.validateReferences(input.draft);
    if (!referenceValidation.ok) {
      return referenceValidation;
    }
    const previousDeltas = calculateDeltas(operationDraftOf(previous));
    if (!previousDeltas.ok) {
      return err(inconsistentJournal(input.operationId));
    }

    const stages = [invertDeltas(previousDeltas.value), input.deltas];
    const balanceKeys = affectedBalanceKeys(stages);
    const currentBalances = this.balanceStore.read(balanceKeys);
    const appliedBalances = applyBalanceStages(currentBalances, stages);
    if (!appliedBalances.ok) {
      return appliedBalances;
    }

    const timestamp = this.journal.nextUpdatedAt(
      this.system.now(),
      previous.updatedAt,
    );
    const prospectiveJournal = this.journal
      .readPostedChronologically()
      .flatMap((postedOperation) => {
        if (postedOperation.id !== input.operationId) {
          return [postedOperation];
        }
        return input.draft.state === 'POSTED'
          ? [replacementPreview(input, previous, timestamp)]
          : [];
      });
    const replayedJournal = replayPostedOperations(prospectiveJournal);
    if (!replayedJournal.ok) {
      return replayedJournal;
    }
    const replacement = this.journal.replace(
      input,
      previous.createdAt,
      timestamp,
    );
    this.balanceStore.write(appliedBalances.value, timestamp);
    return ok(replacement);
  }

  private deleteInTransaction(
    operationId: string,
  ): Result<void, AppError> {
    const operation = this.journal.find(operationId);
    if (!operation) {
      return err(operationNotFound(operationId));
    }
    if (operation.state !== 'POSTED') {
      return err(operationNotPosted(operationId));
    }

    const currentDeltas = calculateDeltas(operationDraftOf(operation));
    if (!currentDeltas.ok) {
      return err(inconsistentJournal(operationId));
    }
    const reversal = invertDeltas(currentDeltas.value);
    const balanceKeys = affectedBalanceKeys([reversal]);
    const currentBalances = this.balanceStore.read(balanceKeys);
    const latestBalanceUpdatedAt = this.balanceStore.latestUpdatedAt(balanceKeys);
    const reversedBalances = applyBalanceStages(currentBalances, [reversal]);
    if (!reversedBalances.ok) {
      return reversedBalances;
    }
    const remainingOperations = this.journal
      .readPostedChronologically()
      .filter((postedOperation) => postedOperation.id !== operationId);
    const remainingJournal = replayPostedOperations(remainingOperations);
    if (!remainingJournal.ok) {
      return remainingJournal;
    }

    this.journal.delete(operationId);
    const previousMutationAt = latestBalanceUpdatedAt === null
      || operation.updatedAt > latestBalanceUpdatedAt
      ? operation.updatedAt
      : latestBalanceUpdatedAt;
    const deletionTimestamp = this.journal.nextUpdatedAt(
      this.system.now(),
      previousMutationAt,
    );
    this.balanceStore.write(reversedBalances.value, deletionTimestamp);
    return ok(undefined);
  }

  private rebuildInTransaction(): Result<BalanceCheckDto, AppError> {
    const operations = this.journal.readPostedChronologically();
    const replayedBalances = replayPostedOperations(operations);
    if (!replayedBalances.ok) {
      return replayedBalances;
    }
    const wasConsistent = this.balanceStore.replaceFromRebuild(
      replayedBalances.value,
      this.system.now(),
    );
    return ok({
      wasConsistent,
      operationCount: operations.length,
      balanceCount: replayedBalances.value.length,
    });
  }

  private validateReferences(
    draft: OperationDraft,
  ): Result<void, AppError> {
    const inventoryItemIds = [...new Set(
      draft.lines.map((line) => line.inventoryItemId),
    )].sort();
    for (const inventoryItemId of inventoryItemIds) {
      if (!this.referenceExists('inventory_items', inventoryItemId)) {
        return err(referenceNotFound('INVENTORY_ITEM', inventoryItemId));
      }
    }

    const holders = [draft.source, draft.destination].filter(
      (holder): holder is Holder => holder !== null,
    );
    const locationIds = [...new Set(
      holders.map((holder) => holder.locationId),
    )].sort();
    for (const locationId of locationIds) {
      if (!this.referenceExists('locations', locationId)) {
        return err(referenceNotFound('LOCATION', locationId));
      }
    }

    const personIds = [...new Set(
      holders.flatMap((holder) =>
        holder.personId === null ? [] : [holder.personId],
      ),
    )].sort();
    for (const personId of personIds) {
      if (!this.referenceExists('responsible_people', personId)) {
        return err(referenceNotFound('RESPONSIBLE_PERSON', personId));
      }
    }

    if (
      draft.documentId !== null &&
      !this.referenceExists('documents', draft.documentId)
    ) {
      return err(referenceNotFound('DOCUMENT', draft.documentId));
    }

    return ok(undefined);
  }

  private referenceExists(tableName: ReferenceTable, id: string): boolean {
    const row = this.sqlite
      .prepare(`SELECT 1 FROM ${tableName} WHERE id = ?`)
      .get(id);
    return row !== undefined;
  }
}
