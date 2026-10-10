import type { DocumentTypeRequirements } from '../../domain/document-types/document-types';
import { validateDocumentDetails, validateDocumentInput } from '../../domain/documents/documents';
import { err, ok, type Result } from '../../domain/result';
import type {
  DocumentCreateRequest,
  DocumentDetailsRequest,
  DocumentDto,
  DocumentLinkRequest,
  DocumentSaveDto,
} from '../../shared/documents/contract';
import type { DocumentTypeQuery } from '../document-types/ports';
import type { TransactionRunner } from '../transaction-runner';
import { storageFailure } from '../storage-failure';
import type { DocumentFailure } from './failures';
import type { DocumentWriter } from './ports';

const DOCUMENT_REGISTER_KIND = 'DOCUMENT_REGISTER';

const duplicateWarning = {
  code: 'POSSIBLE_DUPLICATE_DOCUMENT',
  message: 'Можливий дублікат документа',
} as const;

function documentNotFound(id: string): DocumentFailure {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Документ не знайдено',
    recordType: 'DOCUMENT',
    recordId: id,
  };
}

const statusNotAllowed: DocumentFailure = {
  code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
  message: 'Статус не дозволений для цього типу документа',
};

/**
 * Tier 2. Documents and the links between them. Every command is one transaction, and every
 * check runs before the first write: a returned failure does not roll the transaction back.
 */
export class DocumentCommands<Transaction = unknown> {
  public constructor(
    private readonly transactions: TransactionRunner<Transaction>,
    private readonly documents: DocumentWriter<Transaction>,
    private readonly documentTypes: DocumentTypeQuery,
    private readonly system: { readonly createId: () => string },
  ) {}

  /** The status must belong to the type's route; a likely duplicate is saved with a warning. */
  public create(request: DocumentCreateRequest): Promise<Result<DocumentSaveDto, DocumentFailure>> {
    return this.transactions.run<DocumentSaveDto, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const requirements = this.requirementsOf(request.documentTypeId);
        if (!requirements.ok) return requirements;
        const validated = validateDocumentInput(request, requirements.value);
        if (!validated.ok) return validated;
        const register = this.checkRegisterSelectable(
          transaction,
          validated.value.registerId,
          null,
        );
        if (!register.ok) return register;
        if (
          !this.isStatusAllowed(transaction, {
            documentTypeId: validated.value.documentTypeId,
            statusId: validated.value.statusId,
            retained: null,
          })
        ) {
          return err(statusNotAllowed);
        }
        const possibleDuplicate = this.documents.hasDuplicate(transaction, {
          details: validated.value,
          exceptId: null,
        });
        const id = this.system.createId();
        this.documents.insert(transaction, { id, document: validated.value });
        return this.saved(transaction, id, possibleDuplicate);
      },
    });
  }

  /**
   * Edits the requisites and registration only. Status and the signature flag have their own
   * commands, so a stale form can never carry an outdated status back into the document.
   */
  public update(input: {
    readonly id: string;
    readonly request: DocumentDetailsRequest;
  }): Promise<Result<DocumentSaveDto, DocumentFailure>> {
    return this.transactions.run<DocumentSaveDto, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const { id } = input;
        const requirements = this.requirementsOf(input.request.documentTypeId);
        if (!requirements.ok) return requirements;
        const validated = validateDocumentDetails(input.request, requirements.value);
        if (!validated.ok) return validated;
        const previous = this.documents.find(transaction, { id });
        if (previous === null) return err(documentNotFound(id));
        const register = this.checkRegisterSelectable(
          transaction,
          validated.value.registerId,
          previous.registerId,
        );
        if (!register.ok) return register;
        // The document keeps the status it already has; only the type may change here, so the pair
        // must still be admissible. A status deactivated after the fact is retained rather than
        // rejected: the clerk is editing requisites, not the status.
        if (
          !this.isStatusAllowed(transaction, {
            documentTypeId: validated.value.documentTypeId,
            statusId: previous.statusId,
            retained: { documentTypeId: previous.documentTypeId, statusId: previous.statusId },
          })
        ) {
          return err(statusNotAllowed);
        }
        const possibleDuplicate = this.documents.hasDuplicate(transaction, {
          details: validated.value,
          exceptId: id,
        });
        this.documents.update(transaction, { id, details: validated.value });
        return this.saved(transaction, id, possibleDuplicate);
      },
    });
  }

  public setStatus(input: {
    readonly id: string;
    readonly statusId: string;
  }): Promise<Result<DocumentDto, DocumentFailure>> {
    return this.transactions.run<DocumentDto, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const statusId = input.statusId.trim();
        if (statusId.length === 0) {
          return err({
            code: 'DOCUMENT_STATUS_REQUIRED',
            message: 'Статус документа є обов’язковим',
          });
        }
        const document = this.documents.find(transaction, { id: input.id });
        if (document === null) return err(documentNotFound(input.id));
        if (
          !this.isStatusAllowed(transaction, {
            documentTypeId: document.documentTypeId,
            statusId,
            retained: null,
          })
        ) {
          return err(statusNotAllowed);
        }
        this.documents.setStatus(transaction, { id: input.id, statusId });
        return this.stored(transaction, input.id);
      },
    });
  }

  public setSigned(input: {
    readonly id: string;
    readonly isSigned: boolean;
  }): Promise<Result<DocumentDto, DocumentFailure>> {
    return this.transactions.run<DocumentDto, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (this.documents.find(transaction, { id: input.id }) === null) {
          return err({ code: 'DOCUMENT_NOT_FOUND', message: 'Документ не знайдено' });
        }
        this.documents.setSigned(transaction, input);
        return this.stored(transaction, input.id);
      },
    });
  }

  /** A draft operation also blocks deletion: losing the basis document would change its content. */
  public delete(input: { readonly id: string }): Promise<Result<void, DocumentFailure>> {
    return this.transactions.run<void, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (this.documents.find(transaction, input) === null) {
          return err(documentNotFound(input.id));
        }
        const operationCount = this.documents.countReferencingOperations(transaction, input);
        if (operationCount > 0) {
          return err({
            code: 'DOCUMENT_HAS_OPERATIONS',
            message: 'Документ є підставою операцій — спершу видаліть їх або змініть підставу',
            operationCount,
          });
        }
        this.documents.delete(transaction, input);
        return ok(undefined);
      },
    });
  }

  public link(request: DocumentLinkRequest): Promise<Result<void, DocumentFailure>> {
    return this.transactions.run<void, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        if (request.sourceDocumentId === request.targetDocumentId) {
          return err({
            code: 'DOCUMENT_LINK_INVALID',
            message: 'Документ не можна пов’язати із самим собою',
          });
        }
        const existing = this.bothExist(transaction, request);
        if (!existing.ok) return existing;
        if (this.documents.isLinked(transaction, request)) {
          return err({ code: 'DOCUMENT_ALREADY_LINKED', message: 'Документи вже пов’язані' });
        }
        this.documents.link(transaction, request);
        return ok(undefined);
      },
    });
  }

  public unlink(request: DocumentLinkRequest): Promise<Result<void, DocumentFailure>> {
    return this.transactions.run<void, DocumentFailure>({
      persistenceFailure: storageFailure,
      work: (transaction) => {
        const existing = this.bothExist(transaction, request);
        if (!existing.ok) return existing;
        this.documents.unlink(transaction, request);
        return ok(undefined);
      },
    });
  }

  private isStatusAllowed(
    transaction: Transaction,
    input: {
      readonly documentTypeId: string;
      readonly statusId: string;
      readonly retained: { readonly documentTypeId: string; readonly statusId: string } | null;
    },
  ): boolean {
    const route = this.documents.findStatusRoute(transaction, input);
    return (
      route !== null &&
      route.typeActive &&
      (route.statusActive ||
        (input.retained?.documentTypeId === input.documentTypeId &&
          input.retained.statusId === input.statusId))
    );
  }

  private requirementsOf(
    documentTypeId: string,
  ): Result<DocumentTypeRequirements, DocumentFailure> {
    const documentType = this.documentTypes.find(documentTypeId);
    if (!documentType.ok) {
      return err(
        documentType.error.code === 'STORAGE_FAILURE'
          ? storageFailure
          : { code: 'DOCUMENT_TYPE_NOT_FOUND', message: 'Тип документа не знайдено' },
      );
    }
    return ok({
      requiresNumber: documentType.value.requiresNumber,
      requiresDocumentDate: documentType.value.requiresDocumentDate,
      requiresRegister: documentType.value.requiresRegister,
      requiresRegisterEntryNumber: documentType.value.requiresRegisterEntryNumber,
    });
  }

  /**
   * A register already stored on a document is never revalidated: decision 4 keeps a deactivated
   * register on a document that already had it, so editing an unrelated field never fails because
   * someone deactivated the register later. Only a newly chosen register is checked.
   */
  private checkRegisterSelectable(
    transaction: Transaction,
    registerId: string | null,
    storedRegisterId: string | null,
  ): Result<void, DocumentFailure> {
    if (registerId === null || registerId === storedRegisterId) return ok(undefined);
    const register = this.documents.findRegister(transaction, { id: registerId });
    if (register === null) {
      return err({
        code: 'CATALOG_RECORD_NOT_FOUND',
        message: 'Журнал реєстрації не знайдено',
        recordType: DOCUMENT_REGISTER_KIND,
        recordId: registerId,
      });
    }
    if (!register.isActive) {
      return err({
        code: 'REFERENCE_INACTIVE',
        message: 'Журнал реєстрації деактивовано',
        referenceType: DOCUMENT_REGISTER_KIND,
        referenceId: registerId,
      });
    }
    return ok(undefined);
  }

  private bothExist(
    transaction: Transaction,
    pair: DocumentLinkRequest,
  ): Result<void, DocumentFailure> {
    for (const id of [pair.sourceDocumentId, pair.targetDocumentId]) {
      if (this.documents.find(transaction, { id }) === null) return err(documentNotFound(id));
    }
    return ok(undefined);
  }

  private stored(transaction: Transaction, id: string): Result<DocumentDto, DocumentFailure> {
    const document = this.documents.find(transaction, { id });
    return document === null ? err(storageFailure) : ok(document);
  }

  private saved(
    transaction: Transaction,
    id: string,
    possibleDuplicate: boolean,
  ): Result<DocumentSaveDto, DocumentFailure> {
    const document = this.stored(transaction, id);
    if (!document.ok) return document;
    return ok({
      document: document.value,
      warnings: possibleDuplicate ? [duplicateWarning] : [],
    });
  }
}
