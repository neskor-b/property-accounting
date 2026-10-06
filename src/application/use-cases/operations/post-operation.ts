import { calculateDeltas } from '../../../domain/accounting';
import type { BalanceDelta } from '../../../domain/inventory';
import type { OperationDraft } from '../../../domain/operations';
import { err, ok, type Result } from '../../../domain/result';
import type { DocumentTypeQuery } from '../../ports/document-type-repository';
import type { OperationTypeQuery } from '../../ports/operation-type-repository';
import type {
  AppError,
  OperationDto,
  OperationRepository,
} from '../../ports/operation-repository';

type OperationClock = {
  readonly createId: () => string;
  /** Today's calendar date `YYYY-MM-DD`. */
  readonly today: () => string;
};

/**
 * Tier 1. Resolves the configurable operation type to a movement primitive,
 * decides whether the draft produces any balance effect at all, and delegates
 * the transaction to the repository.
 */
export class PostOperation {
  public constructor(
    private readonly repository: OperationRepository,
    private readonly operationTypes: OperationTypeQuery,
    private readonly documentTypes: DocumentTypeQuery,
    private readonly clock: OperationClock,
  ) {}

  public execute(
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const operationId = this.clock.createId();
    const prepared = this.prepare(operationId, draft);
    if (!prepared.ok) {
      return Promise.resolve(prepared);
    }

    return this.repository.post({
      operationId,
      draft,
      deltas: prepared.value,
    });
  }

  public update(
    operationId: string,
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const prepared = this.prepare(operationId, draft);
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
    operationId: string,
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

    if (draft.documentId !== null) {
      const documentType = this.documentTypes.findByDocument(draft.documentId);
      if (!documentType.ok) {
        return documentType;
      }
      if (!documentType.value.causesMovement) {
        return err({
          code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
          message:
            'Тип документа не спричиняє руху майна і не може бути підставою операції',
          documentTypeId: documentType.value.id,
        });
      }
      if (
        !operationType.value.allowedDocumentTypeIds.includes(
          documentType.value.id,
        )
      ) {
        return err({
          code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
          message:
            'Цей тип документа не є допустимою підставою для цього типу операції',
          operationTypeId: draft.operationTypeId,
          documentTypeId: documentType.value.id,
        });
      }
    }

    // The date is checked here, not in `calculateDeltas`, so that rebuilding
    // the journal never depends on what «today» is.
    if (
      operationType.value.primitive === 'COMMISSION' &&
      draft.operationDate > this.clock.today()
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
}
