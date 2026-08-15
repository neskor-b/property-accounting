import type { Result } from '../../../domain/result';
import type { AppError } from '../../ports/operation-repository';
import type {
  CreateOperationTypeInput,
  OperationTypeAdministration,
  OperationTypeDto,
} from '../../ports/operation-type-repository';

/**
 * Tier 2. The primitive is deliberately absent from every mutator except
 * create: once an operation has been posted with a type, changing its
 * primitive would make historical balances irreproducible.
 */
export class ManageOperationTypes {
  public constructor(
    private readonly repository: OperationTypeAdministration,
  ) {}

  public list(
    includeInactive: boolean,
  ): Result<readonly OperationTypeDto[], AppError> {
    return this.repository.list(includeInactive);
  }

  public create(
    input: CreateOperationTypeInput,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.create({ ...input, name: input.name.trim() });
  }

  public rename(
    operationTypeId: string,
    name: string,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.rename(operationTypeId, name.trim());
  }

  public setBasisDocumentRequired(
    operationTypeId: string,
    required: boolean,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.setBasisDocumentRequired(operationTypeId, required);
  }

  public setAllowedDocumentTypes(
    operationTypeId: string,
    documentTypeIds: readonly string[],
  ): Result<OperationTypeDto, AppError> {
    return this.repository.setAllowedDocumentTypes(
      operationTypeId,
      [...new Set(documentTypeIds)],
    );
  }

  public deactivate(
    operationTypeId: string,
  ): Result<OperationTypeDto, AppError> {
    return this.repository.deactivate(operationTypeId);
  }
}
