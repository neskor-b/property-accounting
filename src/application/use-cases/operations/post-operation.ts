import { calculateDeltas } from '../../../domain/accounting';
import type { BalanceDelta } from '../../../domain/inventory';
import type { OperationDraft } from '../../../domain/operations';
import { err, ok, type Result } from '../../../domain/result';
import type { OperationTypeQuery } from '../../ports/operation-type-repository';
import type {
  AppError,
  OperationDto,
  OperationRepository,
} from '../../ports/operation-repository';

/**
 * Tier 1. Resolves the configurable operation type to a movement primitive,
 * decides whether the draft produces any balance effect at all, and delegates
 * the transaction to the repository.
 */
export class PostOperation {
  public constructor(
    private readonly repository: OperationRepository,
    private readonly operationTypes: OperationTypeQuery,
  ) {}

  public execute(
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const prepared = this.prepare(draft);
    if (!prepared.ok) {
      return Promise.resolve(prepared);
    }

    return this.repository.post({ draft, deltas: prepared.value });
  }

  public update(
    operationId: string,
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const prepared = this.prepare(draft);
    if (!prepared.ok) {
      return Promise.resolve(prepared);
    }

    return this.repository.update({
      operationId,
      draft,
      deltas: prepared.value,
    });
  }

  public deletePosted(operationId: string): Promise<Result<void, AppError>> {
    return this.repository.deletePosted(operationId);
  }

  public deleteDraft(operationId: string): Promise<Result<void, AppError>> {
    return this.repository.deleteDraft(operationId);
  }

  public setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>> {
    return this.repository.setBasisDocument(operationId, documentId);
  }

  /**
   * A draft is validated but produces no deltas. Only a posted operation is
   * handed to the domain for a balance effect.
   */
  private prepare(
    draft: OperationDraft,
  ): Result<readonly BalanceDelta[], AppError> {
    const operationType = this.operationTypes.find(draft.operationTypeId);
    if (!operationType.ok) {
      return operationType;
    }

    if (draft.state === 'DRAFT') {
      return ok([]);
    }

    if (
      operationType.value.basisDocumentRequired &&
      draft.documentId === null
    ) {
      return err({
        code: 'BASIS_DOCUMENT_REQUIRED',
        message: 'Для проведення операції потрібен документ-підстава',
        operationTypeId: draft.operationTypeId,
      });
    }

    return calculateDeltas({
      primitive: operationType.value.primitive,
      operationDate: draft.operationDate,
      source: draft.source,
      destination: draft.destination,
      lines: draft.lines,
    });
  }
}
