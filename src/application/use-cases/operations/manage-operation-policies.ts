import type {
  OperationKindPolicyDto,
  OperationPolicyAdministration,
} from '../../ports/operation-policy-repository';
import type { AppError } from '../../ports/operation-repository';
import type { OperationKind } from '../../../domain/operations';
import { err, type Result } from '../../../domain/result';

export class ManageOperationPolicies {
  public constructor(private readonly repository: OperationPolicyAdministration) {}

  public list(): Result<readonly OperationKindPolicyDto[], AppError> {
    return this.repository.list();
  }

  public setBasisDocumentRequired(
    kind: OperationKind,
    required: boolean,
  ): Result<OperationKindPolicyDto, AppError> {
    if (kind === 'OPENING' && required) {
      return err({
        code: 'DOCUMENT_NOT_ALLOWED',
        message: 'Початковий залишок не може вимагати документ-підставу',
      });
    }
    return this.repository.setBasisDocumentRequired(kind, required);
  }
}
