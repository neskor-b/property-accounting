import { calculateDeltas } from '../../../domain/accounting';
import type { OperationDraft } from '../../../domain/operations';
import { err, ok, type Result } from '../../../domain/result';
import type { OperationPolicyQuery } from '../../ports/operation-policy-repository';
import type {
  AppError,
  OperationDto,
  OperationRepository,
} from '../../ports/operation-repository';

export class PostOperation {
  public constructor(
    private readonly repository: OperationRepository,
    private readonly operationPolicies: OperationPolicyQuery,
  ) {}

  public execute(
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const calculatedDeltas = calculateDeltas(draft);
    if (!calculatedDeltas.ok) {
      return Promise.resolve(calculatedDeltas);
    }
    const policyValidation = this.validateBasisDocumentPolicy(draft);
    if (!policyValidation.ok) {
      return Promise.resolve(policyValidation);
    }

    return this.repository.post({
      draft,
      deltas: calculatedDeltas.value,
    });
  }

  public update(
    operationId: string,
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const calculatedDeltas = calculateDeltas(draft);
    if (!calculatedDeltas.ok) {
      return Promise.resolve(calculatedDeltas);
    }
    const policyValidation = this.validateBasisDocumentPolicy(draft);
    if (!policyValidation.ok) {
      return Promise.resolve(policyValidation);
    }

    return this.repository.update({
      operationId,
      draft,
      deltas: calculatedDeltas.value,
    });
  }

  public deletePosted(
    operationId: string,
  ): Promise<Result<void, AppError>> {
    return this.repository.deletePosted(operationId);
  }

  public deleteDraft(
    operationId: string,
  ): Promise<Result<void, AppError>> {
    return this.repository.deleteDraft(operationId);
  }

  public setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>> {
    return this.repository.setBasisDocument(operationId, documentId);
  }

  private validateBasisDocumentPolicy(
    draft: OperationDraft,
  ): Result<void, AppError> {
    if (draft.state === 'DRAFT' || draft.kind === 'OPENING') {
      return ok(undefined);
    }
    const policy = this.operationPolicies.find(draft.kind);
    if (!policy.ok) {
      return policy;
    }
    if (policy.value.basisDocumentRequired && draft.documentId === null) {
      return err({
        code: 'BASIS_DOCUMENT_REQUIRED',
        message: 'Для проведення операції потрібен документ-підстава',
        operationKind: draft.kind,
      });
    }
    return ok(undefined);
  }
}
