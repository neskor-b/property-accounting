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
  DocumentTypeUpdateRequest,
  DocumentTypeUpdateResult,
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

const statusInUse: DocumentTypeFailure = {
  code: 'STATUS_CONFIGURATION_IN_USE',
  message: 'Статус використовується документом і не може бути прибраний',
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
      const name = this.checkName(transaction, { name: request.name, exceptId: null });
      if (!name.ok) return name;
      const route =
        request.statusIds === undefined
          ? null
          : this.checkNewRoute(transaction, {
              statusIds: request.statusIds,
              finalStatusIds: request.finalStatusIds ?? [],
            });
      if (route !== null && !route.ok) return route;

      const id = this.system.createId();
      this.documentTypes.insert(transaction, {
        id,
        name: name.value,
        causesMovement: request.causesMovement,
        requirements: request.requirements,
      });
      if (route !== null) {
        this.writeRoute(transaction, {
          documentTypeId: id,
          statusIds: route.value,
          finalStatusIds: request.finalStatusIds ?? [],
        });
      }
      return this.stored(transaction, id);
    });
  }

  public rename(input: {
    readonly documentTypeId: string;
    readonly name: string;
  }): Promise<Result<DocumentTypeDto, DocumentTypeFailure>> {
    return this.runForType((transaction) => {
      const id = input.documentTypeId;
      if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
      const name = this.checkName(transaction, { name: input.name, exceptId: id });
      if (!name.ok) return name;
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
      const movement = this.checkCausesMovement(transaction, {
        id,
        causesMovement: request.causesMovement,
      });
      if (!movement.ok) return movement;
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
        const checked = this.checkRoute(transaction, { documentTypeId, statusIds: route.value });
        if (!checked.ok) return checked;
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

  /**
   * Saves the whole card in one transaction: name, basis flag, required fields, the route and the
   * finality of each of its steps. Every check of the single-aspect commands runs first, so a
   * refusal leaves the type exactly as it was; a step outside `finalStatusIds` becomes non-final.
   */
  public update(
    request: DocumentTypeUpdateRequest,
  ): Promise<Result<DocumentTypeUpdateResult, DocumentTypeFailure>> {
    return this.transactions.run<DocumentTypeUpdateResult, DocumentTypeFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const id = request.documentTypeId;
        if (this.documentTypes.find(transaction, { id }) === null) return err(notFound(id));
        const name = this.checkName(transaction, { name: request.name, exceptId: id });
        if (!name.ok) return name;
        const movement = this.checkCausesMovement(transaction, {
          id,
          causesMovement: request.causesMovement,
        });
        if (!movement.ok) return movement;
        const route = this.checkNewRoute(transaction, request);
        if (!route.ok) return route;
        if (
          this.documentTypes.hasDocumentsOutsideRoute(transaction, {
            documentTypeId: id,
            statusIds: route.value,
          })
        ) {
          return err(statusInUse);
        }

        this.documentTypes.rename(transaction, { id, name: name.value });
        this.documentTypes.setCausesMovement(transaction, {
          id,
          causesMovement: request.causesMovement,
        });
        this.documentTypes.setRequirements(transaction, { id, requirements: request.requirements });
        this.writeRoute(transaction, {
          documentTypeId: id,
          statusIds: route.value,
          finalStatusIds: request.finalStatusIds,
        });
        const documentType = this.stored(transaction, id);
        if (!documentType.ok) return documentType;
        return ok({
          documentType: documentType.value,
          statuses: this.documentTypes.listStatuses(transaction, {
            documentTypeId: id,
            includeInactive: true,
          }),
        });
      },
    });
  }

  /** A normalized name no other type holds; `exceptId` is the type being renamed. */
  private checkName(
    transaction: Transaction,
    input: { readonly name: string; readonly exceptId: string | null },
  ): Result<string, DocumentTypeFailure> {
    const name = normalizeDocumentTypeName(input.name);
    if (!name.ok) return name;
    if (
      this.documentTypes.isNameTaken(transaction, { name: name.value, exceptId: input.exceptId })
    ) {
      return err(nameTaken(name.value));
    }
    return name;
  }

  /** Turning the basis flag off is refused once a posted operation rests on a document of the type. */
  private checkCausesMovement(
    transaction: Transaction,
    input: { readonly id: string; readonly causesMovement: boolean },
  ): Result<void, DocumentTypeFailure> {
    if (
      !input.causesMovement &&
      this.documentTypes.hasPostedBasisOperations(transaction, { id: input.id })
    ) {
      return err({
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Документ цього типу вже є підставою проведеної операції, тому вимкнути цю можливість не можна',
        documentTypeId: input.id,
      });
    }
    return ok(undefined);
  }

  /** Every status of a validated route exists, and no document of the type sits in a dropped one. */
  private checkRoute(
    transaction: Transaction,
    input: { readonly documentTypeId: string; readonly statusIds: readonly string[] },
  ): Result<void, DocumentTypeFailure> {
    const existing = this.documentTypes.listExistingStatusIds(transaction, {
      ids: input.statusIds,
    });
    if (existing.length !== input.statusIds.length) return err(statusNotFound);
    if (this.documentTypes.hasDocumentsOutsideRoute(transaction, input)) return err(statusInUse);
    return ok(undefined);
  }

  /**
   * A route as a card or a new type submits it: no repeated status, every status exists, every
   * final step is on the route. Whether documents block it is the caller's check.
   */
  private checkNewRoute(
    transaction: Transaction,
    input: { readonly statusIds: readonly string[]; readonly finalStatusIds: readonly string[] },
  ): Result<readonly string[], DocumentTypeFailure> {
    const route = validateStatusRoute(input.statusIds);
    if (!route.ok) return route;
    const existing = this.documentTypes.listExistingStatusIds(transaction, { ids: route.value });
    if (existing.length !== route.value.length) return err(statusNotFound);
    if (input.finalStatusIds.some((statusId) => !route.value.includes(statusId))) {
      return err(statusNotFound);
    }
    return route;
  }

  /** Writes the route in order and sets every step's finality; a step not listed is non-final. */
  private writeRoute(
    transaction: Transaction,
    input: {
      readonly documentTypeId: string;
      readonly statusIds: readonly string[];
      readonly finalStatusIds: readonly string[];
    },
  ): void {
    const finalIds = new Set(input.finalStatusIds);
    this.documentTypes.replaceStatusRoute(transaction, {
      documentTypeId: input.documentTypeId,
      statusIds: input.statusIds,
    });
    for (const statusId of input.statusIds) {
      this.documentTypes.setStatusFinality(transaction, {
        documentTypeId: input.documentTypeId,
        statusId,
        isFinal: finalIds.has(statusId),
      });
    }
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
