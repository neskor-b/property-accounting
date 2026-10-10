import {
  normalizeDocumentTypeName,
  validateStatusRoute,
} from '../../domain/document-types/document-types';
import { err, ok, type Result } from '../../domain/result';
import type {
  DocumentTypeCausesMovementRequest,
  DocumentTypeCreateRequest,
  DocumentTypeDto,
  DocumentTypeRequiredFieldsRequest,
  DocumentTypeStatusDto,
  DocumentTypeStatusFinalityRequest,
  DocumentTypeStatusRouteRequest,
} from '../../shared/document-types/contract';
import type { TransactionRunner } from '../transaction-runner';
import { storageFailure } from '../storage-failure';
import type { DocumentTypeFailure } from './failures';
import type { DocumentTypeWriter } from './ports';

function notFound(documentTypeId: string): DocumentTypeFailure {
  return { code: 'DOCUMENT_TYPE_NOT_FOUND', message: 'Тип документа не знайдено', documentTypeId };
}

function nameTaken(name: string): DocumentTypeFailure {
  return {
    code: 'DOCUMENT_TYPE_NAME_TAKEN',
    message: 'Тип документа з такою назвою вже існує',
    name,
  };
}

const statusNotFound: DocumentTypeFailure = {
  code: 'STATUS_CONFIGURATION_NOT_FOUND',
  message: 'Статус не знайдено',
};

/**
 * Tier 2. The document type is the configurable justification of a movement. `causesMovement` is
 * deliberately locked once the type has backed a posted operation: history would otherwise point
 * at a document that cannot move property. Every check runs before the first write: a returned
 * failure does not roll the transaction back.
 */
export class DocumentTypeCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly documentTypes: DocumentTypeWriter<Transaction>,
    private readonly system: { readonly createId: () => string },
  ) {}

  public create(
    request: DocumentTypeCreateRequest,
  ): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const name = normalizeDocumentTypeName(request.name);
      if (!name.ok) return name;
      if (this.documentTypes.isNameTaken(transaction, { name: name.value, exceptId: null })) {
        return err(nameTaken(name.value));
      }
      const id = this.system.createId();
      this.documentTypes.insert(transaction, {
        id,
        name: name.value,
        causesMovement: request.causesMovement,
        requirements: request.requirements,
      });
      return this.stored(transaction, id);
    });
  }

  public rename(input: {
    readonly documentTypeId: string;
    readonly name: string;
  }): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const id = input.documentTypeId;
      const name = normalizeDocumentTypeName(input.name);
      if (!name.ok) return name;
      if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
      if (this.documentTypes.isNameTaken(transaction, { name: name.value, exceptId: id })) {
        return err(nameTaken(name.value));
      }
      this.documentTypes.rename(transaction, { id, name: name.value });
      return this.stored(transaction, id);
    });
  }

  public setRequirements(
    request: DocumentTypeRequiredFieldsRequest,
  ): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const id = request.documentTypeId;
      if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
      this.documentTypes.setRequirements(transaction, { id, requirements: request.requirements });
      return this.stored(transaction, id);
    });
  }

  /** Turning it off is refused once a posted operation rests on a document of the type. */
  public setCausesMovement(
    request: DocumentTypeCausesMovementRequest,
  ): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const id = request.documentTypeId;
      if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
      if (
        !request.causesMovement &&
        this.documentTypes.hasPostedBasisOperations(transaction, { id })
      ) {
        return err({
          code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
          message:
            'Документ цього типу вже є підставою проведеної операції, тому вимкнути цю можливість не можна',
          documentTypeId: id,
        });
      }
      this.documentTypes.setCausesMovement(transaction, {
        id,
        causesMovement: request.causesMovement,
      });
      return this.stored(transaction, id);
    });
  }

  public deactivate(input: {
    readonly documentTypeId: string;
  }): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const id = input.documentTypeId;
      if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
      this.documentTypes.deactivate(transaction, { id });
      return this.stored(transaction, id);
    });
  }

  /**
   * Replaces the route. Every status must exist, and no document of the type may hold a status the
   * new route drops. Returns the stored route including deactivated statuses.
   */
  public replaceStatusRoute(
    request: DocumentTypeStatusRouteRequest,
  ): Promise<Result<readonly DocumentTypeStatusDto[], DocumentTypeFailure>> {
    return this.transactions.run<readonly DocumentTypeStatusDto[], DocumentTypeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const documentTypeId = request.documentTypeId;
        const route = validateStatusRoute(request.statusIds);
        if (!route.ok) return route;
        if (this.documentTypes.find(transaction, { id: documentTypeId }) === null) {
          return err(notFound(documentTypeId));
        }
        const existing = this.documentTypes.listExistingStatusIds(transaction, {
          ids: route.value,
        });
        if (existing.length !== route.value.length) return err(statusNotFound);
        if (
          this.documentTypes.hasDocumentsOutsideRoute(transaction, {
            documentTypeId,
            statusIds: route.value,
          })
        ) {
          return err({
            code: 'STATUS_CONFIGURATION_IN_USE',
            message: 'Статус використовується документом і не може бути прибраний',
          });
        }
        this.documentTypes.replaceStatusRoute(transaction, {
          documentTypeId,
          statusIds: route.value,
        });
        return ok(
          this.documentTypes.listStatuses(transaction, { documentTypeId, includeInactive: true }),
        );
      },
    });
  }

  public setStatusFinality(
    request: DocumentTypeStatusFinalityRequest,
  ): Promise<Result<DocumentTypeStatusDto, DocumentTypeFailure>> {
    return this.transactions.run<DocumentTypeStatusDto, DocumentTypeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const { documentTypeId, statusId } = request;
        if (this.documentTypes.findStatus(transaction, { documentTypeId, statusId }) === null) {
          return err(statusNotFound);
        }
        this.documentTypes.setStatusFinality(transaction, {
          documentTypeId,
          statusId,
          isFinal: request.isFinal,
        });
        const stored = this.documentTypes.findStatus(transaction, { documentTypeId, statusId });
        return stored === null ? err(statusNotFound) : ok(stored);
      },
    });
  }

  private runForType(
    work: (transaction: Transaction) => Result<DocumentTypeDto, DocumentTypeFailure>,
  ): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.transactions.run<DocumentTypeDto, DocumentTypeFailure>({
      persistenceFailure: storageFailure,
      work,
    });
  }

  private stored(
    transaction: Transaction,
    id: string,
  ): Result<DocumentTypeDto, DocumentTypeFailure> {
    const stored = this.documentTypes.find(transaction, { id });
    return stored === null ? err(notFound(id)) : ok(stored);
  }
}
