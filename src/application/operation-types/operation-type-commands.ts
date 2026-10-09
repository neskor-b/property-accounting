import { err, ok, type Result } from '../../domain/result';
import type {
  OperationTypeAllowedDocumentTypesRequest,
  OperationTypeCreateRequest,
  OperationTypeDto,
} from '../../shared/operation-types/contract';
import type { TransactionRunner } from '../ports/transaction-runner';
import { storageFailure } from '../storage-failure';
import type { OperationTypeFailure } from './failures';
import type { OperationTypeWriter } from './ports';

function notFound(operationTypeId: string): OperationTypeFailure {
  return { code: 'OPERATION_TYPE_NOT_FOUND', message: 'Тип операції не знайдено', operationTypeId };
}

function nameTaken(name: string): OperationTypeFailure {
  return {
    code: 'OPERATION_TYPE_NAME_TAKEN',
    message: 'Тип операції з такою назвою вже існує',
    name,
  };
}

/**
 * Tier 2. The primitive is deliberately absent from every mutator except create: once an operation
 * has been posted with a type, changing its primitive would make historical balances
 * irreproducible. Every command returns the stored type after the change.
 */
export class OperationTypeCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly operationTypes: OperationTypeWriter<Transaction>,
    private readonly system: { readonly createId: () => string },
  ) {}

  public create(
    request: OperationTypeCreateRequest,
  ): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const name = request.name.trim();
      if (this.operationTypes.isNameTaken(transaction, { name, exceptId: null })) {
        return err(nameTaken(name));
      }
      const id = this.system.createId();
      this.operationTypes.insert(transaction, {
        id,
        name,
        primitive: request.primitive,
        basisDocumentRequired: request.basisDocumentRequired,
      });
      return this.stored(transaction, id);
    });
  }

  public rename(input: {
    readonly operationTypeId: string;
    readonly name: string;
  }): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const id = input.operationTypeId;
      const name = input.name.trim();
      if (this.operationTypes.find(transaction, { id }) === null) return err(notFound(id));
      if (this.operationTypes.isNameTaken(transaction, { name, exceptId: id })) {
        return err(nameTaken(name));
      }
      this.operationTypes.rename(transaction, { id, name });
      return this.stored(transaction, id);
    });
  }

  public setBasisDocumentRequired(input: {
    readonly operationTypeId: string;
    readonly required: boolean;
  }): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const id = input.operationTypeId;
      if (this.operationTypes.find(transaction, { id }) === null) return err(notFound(id));
      this.operationTypes.setBasisDocumentRequired(transaction, { id, required: input.required });
      return this.stored(transaction, id);
    });
  }

  /**
   * Replaces the allow-list. Only a document type that causes movement may be on it. Every check
   * runs before the first write: a returned failure does not roll the transaction back.
   */
  public setAllowedDocumentTypes(
    request: OperationTypeAllowedDocumentTypesRequest,
  ): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const id = request.operationTypeId;
      if (this.operationTypes.find(transaction, { id }) === null) return err(notFound(id));
      const documentTypeIds = [...new Set(request.documentTypeIds)];
      const states = new Map(
        this.operationTypes
          .listDocumentTypeStates(transaction, { ids: documentTypeIds })
          .map((state) => [state.id, state.causesMovement]),
      );
      for (const documentTypeId of documentTypeIds) {
        const causesMovement = states.get(documentTypeId);
        if (causesMovement === undefined) {
          return err({
            code: 'DOCUMENT_TYPE_NOT_FOUND',
            message: 'Тип документа не знайдено',
            documentTypeId,
          });
        }
        if (!causesMovement) {
          return err({
            code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
            message: 'Для цього типу документа вимкнено можливість бути підставою операції',
            documentTypeId,
          });
        }
      }
      this.operationTypes.replaceAllowedDocumentTypes(transaction, { id, documentTypeIds });
      return this.stored(transaction, id);
    });
  }

  public deactivate(input: {
    readonly operationTypeId: string;
  }): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const id = input.operationTypeId;
      if (this.operationTypes.find(transaction, { id }) === null) return err(notFound(id));
      this.operationTypes.deactivate(transaction, { id });
      return this.stored(transaction, id);
    });
  }

  private run(
    work: (transaction: Transaction) => Result<OperationTypeDto, OperationTypeFailure>,
  ): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.transactions.run<OperationTypeDto, OperationTypeFailure>({
      persistenceFailure: storageFailure,
      work,
    });
  }

  private stored(
    transaction: Transaction,
    id: string,
  ): Result<OperationTypeDto, OperationTypeFailure> {
    const stored = this.operationTypes.find(transaction, { id });
    return stored === null ? err(notFound(id)) : ok(stored);
  }
}
