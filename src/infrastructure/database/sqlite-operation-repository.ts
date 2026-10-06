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
import { calculateDeltas, type DomainError } from '../../domain/accounting';
import type { BalanceDelta } from '../../domain/inventory';
import type { MovementPrimitive } from '../../domain/movement';
import type { OperationDraft, PostedMovement } from '../../domain/operations';
import { err, ok, type Result } from '../../domain/result';
import { SqliteBalanceStore } from './sqlite-balance-store';
import { SqliteOperationJournal } from './sqlite-operation-journal';

type RepositorySystem = {
  readonly createId: () => string;
  readonly now: () => string;
};

type ReferenceTable =
  'inventory_items' | 'locations' | 'responsible_people' | 'documents';

const defaultSystem: RepositorySystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

function movementOf(operation: OperationDto): PostedMovement {
  return {
    operationId: operation.id,
    primitive: operation.primitive,
    operationDate: operation.operationDate,
    source: operation.source,
    destination: operation.destination,
    lines: [...operation.lines],
  };
}

/**
 * A stored draft never produced a balance effect, so its deltas are empty. Only
 * a posted operation is handed to the domain for recomputation. This mirrors the
 * draft decision the use case owns on the forward path.
 */
function movementDeltas(
  operation: OperationDto,
): Result<BalanceDelta[], DomainError> {
  return operation.state === 'DRAFT'
    ? ok([])
    : calculateDeltas(movementOf(operation));
}

function draftOf(operation: OperationDto): OperationDraft {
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

function replacementPreview(
  input: ReplaceOperationInput,
  previous: OperationDto,
  updatedAt: string,
  primitive: MovementPrimitive,
  editedAt: string | null,
): OperationDto {
  return {
    id: input.operationId,
    operationTypeId: input.draft.operationTypeId,
    primitive,
    state: input.draft.state,
    operationDate: input.draft.operationDate,
    note: input.draft.note,
    documentId: input.draft.documentId,
    source: input.draft.source,
    destination: input.draft.destination,
    lines: input.draft.lines,
    editedAt,
    createdAt: previous.createdAt,
    updatedAt,
  };
}

function referenceNotFound(
  referenceType: Extract<
    AppError,
    { code: 'REFERENCE_NOT_FOUND' }
  >['referenceType'],
  referenceId: string,
): AppError {
  return {
    code: 'REFERENCE_NOT_FOUND',
    message: 'Пов’язаний запис не знайдено',
    referenceType,
    referenceId,
  };
}

type InactiveRefType = Extract<
  AppError,
  { code: 'REFERENCE_INACTIVE' }
>['referenceType'];

const inactiveRefMessages: Readonly<Record<InactiveRefType, string>> = {
  INVENTORY_ITEM: 'Картку майна заархівовано',
  LOCATION: 'Місце зберігання деактивовано',
  RESPONSIBLE_PERSON: 'Відповідальну особу деактивовано',
};

function referenceInactive(
  referenceType: InactiveRefType,
  referenceId: string,
): AppError {
  return {
    code: 'REFERENCE_INACTIVE',
    message: inactiveRefMessages[referenceType],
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

function operationNotDraft(operationId: string): AppError {
  return {
    code: 'OPERATION_NOT_DRAFT',
    message: 'Операція не є чернеткою',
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

  public async deleteDraft(
    operationId: string,
  ): Promise<Result<void, AppError>> {
    try {
      const deleteImmediately = this.sqlite.transaction(() =>
        this.deleteDraftInTransaction(operationId),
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
        const draft = { ...draftOf(previous), documentId };
        const deltas = movementDeltas(previous);
        if (!deltas.ok) return deltas;
        return this.updateInTransaction({
          operationId,
          draft,
          deltas: deltas.value,
        });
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

  public async checkBalances(): Promise<Result<BalanceCheckDto, AppError>> {
    try {
      const operations = this.journal.readPostedChronologically();
      const replayedBalances = replayPostedOperations(operations);
      if (!replayedBalances.ok) {
        return replayedBalances;
      }
      return ok({
        wasConsistent: this.balanceStore.matches(replayedBalances.value),
        operationCount: operations.length,
        balanceCount: replayedBalances.value.length,
      });
    } catch {
      return err(storageFailure());
    }
  }

  private postInTransaction(
    input: PersistOperationInput,
  ): Result<OperationDto, AppError> {
    const referenceValidation = this.validateReferences(input.draft, null);
    if (!referenceValidation.ok) {
      return referenceValidation;
    }

    const balanceKeys = affectedBalanceKeys([input.deltas]);
    const currentBalances = this.balanceStore.read(balanceKeys);
    const appliedBalances = applyBalanceStages(currentBalances, [input.deltas]);
    if (!appliedBalances.ok) {
      return appliedBalances;
    }

    const createdAt = this.journal.nextCreatedAt(this.system.now());
    const operation = this.journal.insert({
      input,
      createdAt,
      postedAt:
        input.draft.state === 'POSTED'
          ? this.journal.nextPostedAt(createdAt)
          : null,
    });
    this.balanceStore.write(appliedBalances.value, createdAt);
    return ok(operation);
  }

  private updateInTransaction(
    input: ReplaceOperationInput,
  ): Result<OperationDto, AppError> {
    const previous = this.journal.find(input.operationId);
    if (!previous) {
      return err(operationNotFound(input.operationId));
    }

    const referenceValidation = this.validateReferences(input.draft, previous);
    if (!referenceValidation.ok) {
      return referenceValidation;
    }
    const previousDeltas = movementDeltas(previous);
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
    const editedAt =
      previous.state === 'POSTED' ? timestamp : previous.editedAt;
    const primitive = this.journal.resolvePrimitive(
      input.draft.operationTypeId,
    );
    const prospectiveJournal = this.journal.readPostedChronologically();
    const previousJournalIndex = prospectiveJournal.findIndex(
      (operation) => operation.id === input.operationId,
    );
    const prospectiveReplacement = replacementPreview(
      input,
      previous,
      timestamp,
      primitive,
      editedAt,
    );
    if (previousJournalIndex >= 0) {
      prospectiveJournal.splice(
        previousJournalIndex,
        1,
        ...(input.draft.state === 'POSTED' ? [prospectiveReplacement] : []),
      );
    } else if (input.draft.state === 'POSTED') {
      prospectiveJournal.push(prospectiveReplacement);
    }
    const replayedJournal = replayPostedOperations(prospectiveJournal);
    if (!replayedJournal.ok) {
      return replayedJournal;
    }
    const replacement = this.journal.replace({
      input,
      createdAt: previous.createdAt,
      updatedAt: timestamp,
      postedAt: this.postingTimestampForReplacement(
        previous,
        input.draft,
        timestamp,
      ),
      editedAt,
    });
    this.balanceStore.writeReplayed(balanceKeys, replayedJournal.value, timestamp);
    return ok(replacement);
  }

  private deleteDraftInTransaction(
    operationId: string,
  ): Result<void, AppError> {
    const operation = this.journal.find(operationId);
    if (!operation) {
      return err(operationNotFound(operationId));
    }
    if (operation.state !== 'DRAFT') {
      return err(operationNotDraft(operationId));
    }
    this.journal.delete(operationId);
    return ok(undefined);
  }

  private postingTimestampForReplacement(
    previous: OperationDto,
    replacementDraft: OperationDraft,
    updatedAt: string,
  ): string | null {
    if (replacementDraft.state === 'DRAFT') {
      return null;
    }
    if (previous.state === 'POSTED') {
      const existingPostedAt = this.journal.findPostedAt(previous.id);
      if (existingPostedAt === null) {
        throw new Error('Posted operation has no posting timestamp');
      }
      return existingPostedAt;
    }
    return this.journal.nextPostedAt(updatedAt);
  }

  private deleteInTransaction(operationId: string): Result<void, AppError> {
    const operation = this.journal.find(operationId);
    if (!operation) {
      return err(operationNotFound(operationId));
    }
    if (operation.state !== 'POSTED') {
      return err(operationNotPosted(operationId));
    }

    // Lines of other operations take shares launched by this one; the journal
    // would no longer replay without it, so say so instead of failing on the
    // foreign key.
    if (this.journal.isLaunchReferenced(operationId)) {
      return err(inconsistentJournal(operationId));
    }
    const currentDeltas = movementDeltas(operation);
    if (!currentDeltas.ok) {
      return err(inconsistentJournal(operationId));
    }
    const reversal = invertDeltas(currentDeltas.value);
    const balanceKeys = affectedBalanceKeys([reversal]);
    const currentBalances = this.balanceStore.read(balanceKeys);
    const latestBalanceUpdatedAt =
      this.balanceStore.latestUpdatedAt(balanceKeys);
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

    // The reversal empties the share this operation launched; the emptied row
    // is dropped because it would reference the operation being deleted.
    this.balanceStore.removeLaunchedShares(operationId);
    this.journal.delete(operationId);
    const previousMutationAt =
      latestBalanceUpdatedAt === null ||
      operation.updatedAt > latestBalanceUpdatedAt
        ? operation.updatedAt
        : latestBalanceUpdatedAt;
    const deletionTimestamp = this.journal.nextUpdatedAt(
      this.system.now(),
      previousMutationAt,
    );
    this.balanceStore.write(
      reversedBalances.value.filter(
        (balance) => balance.serviceOperationId !== operationId,
      ),
      deletionTimestamp,
    );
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
    previous: OperationDto | null,
  ): Result<void, AppError> {
    const inventoryItemIds = [
      ...new Set(draft.lines.map((line) => line.inventoryItemId)),
    ].sort();
    for (const inventoryItemId of inventoryItemIds) {
      if (!this.referenceExists('inventory_items', inventoryItemId)) {
        return err(referenceNotFound('INVENTORY_ITEM', inventoryItemId));
      }
      const retainedInventoryItem =
        previous?.lines.some(
          (line) => line.inventoryItemId === inventoryItemId,
        ) ?? false;
      if (
        !retainedInventoryItem &&
        !this.activeReferenceExists('inventory_items', inventoryItemId)
      ) {
        return err(referenceInactive('INVENTORY_ITEM', inventoryItemId));
      }
    }

    const holderSlots = [
      { proposed: draft.source, retained: previous?.source ?? null },
      { proposed: draft.destination, retained: previous?.destination ?? null },
    ];
    for (const { proposed, retained } of holderSlots) {
      if (proposed === null) {
        continue;
      }
      const locationId = proposed.locationId;
      if (!this.referenceExists('locations', locationId)) {
        return err(referenceNotFound('LOCATION', locationId));
      }
      if (
        retained?.locationId !== locationId &&
        !this.activeReferenceExists('locations', locationId)
      ) {
        return err(referenceInactive('LOCATION', locationId));
      }
      const personId = proposed.personId;
      if (personId === null) {
        continue;
      }
      if (!this.referenceExists('responsible_people', personId)) {
        return err(referenceNotFound('RESPONSIBLE_PERSON', personId));
      }
      if (
        retained?.personId !== personId &&
        !this.activeReferenceExists('responsible_people', personId)
      ) {
        return err(referenceInactive('RESPONSIBLE_PERSON', personId));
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

  private activeReferenceExists(
    tableName: Exclude<ReferenceTable, 'documents'>,
    id: string,
  ): boolean {
    const row = this.sqlite
      .prepare(`SELECT 1 FROM ${tableName} WHERE id = ? AND is_active = 1`)
      .get(id);
    return row !== undefined;
  }
}
