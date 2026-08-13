import { calculateDeltas } from '../../../domain/accounting';
import type { OperationDraft } from '../../../domain/operations';
import type { Result } from '../../../domain/result';
import type {
  AppError,
  OperationDto,
  OperationRepository,
} from '../../ports/operation-repository';

export class PostOperation {
  public constructor(private readonly repository: OperationRepository) {}

  public execute(
    draft: OperationDraft,
  ): Promise<Result<OperationDto, AppError>> {
    const calculatedDeltas = calculateDeltas(draft);
    if (!calculatedDeltas.ok) {
      return Promise.resolve(calculatedDeltas);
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

  public setBasisDocument(
    operationId: string,
    documentId: string,
  ): Promise<Result<OperationDto, AppError>> {
    return this.repository.setBasisDocument(operationId, documentId);
  }
}
