import { err, ok, type Result } from '../../domain/result';
import type {
  BasisDocumentRule,
  BasisDocumentGroupRule,
  OperationTypeBasisDocumentsRequest,
  OperationTypeCreateRequest,
  OperationTypeDto,
} from '../../shared/operation-types/contract';
import type { TransactionRunner } from '../transaction-runner';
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
      const refusal = this.refuseBasisDocuments(transaction, {
        basisDocuments: request.basisDocuments,
        basisDocumentGroups: request.basisDocumentGroups ?? [],
        currentDocumentTypeIds: [],
      });
      if (refusal !== null) return err(refusal);
      this.operationTypes.insert(transaction, { id, name, primitive: request.primitive });
      this.operationTypes.replaceBasisDocuments(transaction, {
        id,
        basisDocuments: request.basisDocuments,
        basisDocumentGroups: request.basisDocumentGroups ?? [],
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

  /**
   * Replaces the basis list. Every rule is checked before the first write: a returned failure
   * does not roll the transaction back.
   */
  public setBasisDocuments(
    request: OperationTypeBasisDocumentsRequest,
  ): Promise<Result<OperationTypeDto, OperationTypeFailure>> {
    return this.run((transaction) => {
      const id = request.operationTypeId;
      const current = this.operationTypes.find(transaction, { id });
      if (current === null) return err(notFound(id));
      const refusal = this.refuseBasisDocuments(transaction, {
        basisDocuments: request.basisDocuments,
        basisDocumentGroups: request.basisDocumentGroups ?? [],
        currentDocumentTypeIds: [
          ...current.basisDocuments.map((rule) => rule.documentTypeId),
          ...current.basisDocumentGroups.flatMap((group) =>
            group.documentTypes.map((type) => type.documentTypeId),
          ),
        ],
      });
      if (refusal !== null) return err(refusal);
      this.operationTypes.replaceBasisDocuments(transaction, {
        id,
        basisDocuments: request.basisDocuments,
        basisDocumentGroups: request.basisDocumentGroups ?? [],
      });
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

  /**
   * The first rule that cannot join the list, or `null`. A document type must exist and be able
   * to be a basis; an inactive one stays only if the list already holds it.
   */
  private refuseBasisDocuments(
    transaction: Transaction,
    input: {
      readonly basisDocuments: readonly BasisDocumentRule[];
      readonly basisDocumentGroups: readonly BasisDocumentGroupRule[];
      readonly currentDocumentTypeIds: readonly string[];
    },
  ): OperationTypeFailure | null {
    const ids = [
      ...input.basisDocuments.map((rule) => rule.documentTypeId),
      ...input.basisDocumentGroups.flatMap((group) => group.documentTypeIds),
    ];
    const groupIds = input.basisDocumentGroups.map((group) => group.id);
    if (
      ids.length > 50 ||
      new Set(ids).size !== ids.length ||
      new Set(groupIds).size !== groupIds.length ||
      input.basisDocumentGroups.some(
        (group) =>
          !/^[a-zA-Z0-9_-]+$/.test(group.id) ||
          !group.name.trim() ||
          group.name.trim().length > 200 ||
          group.documentTypeIds.length < 2 ||
          group.documentTypeIds.length > 50,
      )
    ) {
      return {
        code: 'BASIS_DOCUMENT_CONFIGURATION_INVALID',
        message:
          'Підстави мають містити різні типи (до 50 загалом), а переліки — унікальний ідентифікатор, назву до 200 символів і від 2 до 50 типів',
      };
    }
    const states = new Map(
      this.operationTypes
        .listDocumentTypeStates(transaction, {
          ids,
        })
        .map((state) => [state.id, state]),
    );
    for (const documentTypeId of ids) {
      const state = states.get(documentTypeId);
      if (state === undefined) {
        return {
          code: 'DOCUMENT_TYPE_NOT_FOUND',
          message: 'Тип документа не знайдено',
          documentTypeId,
        };
      }
      if (!state.causesMovement) {
        return {
          code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
          message: 'Для цього типу документа вимкнено можливість бути підставою операції',
          documentTypeId,
        };
      }
      if (!state.isActive && !input.currentDocumentTypeIds.includes(documentTypeId)) {
        return {
          code: 'DOCUMENT_TYPE_INACTIVE',
          message: 'Тип документа деактивовано',
          documentTypeId,
        };
      }
    }
    return null;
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
