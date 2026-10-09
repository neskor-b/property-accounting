import {
  validateDocumentDetails,
  validateDocumentInput,
  type DocumentDetails,
  type DocumentInput,
} from '../../../domain/documents';
import type { DocumentTypeRequirements } from '../../../domain/document-types/document-types';
import { err, ok, type Result } from '../../../domain/result';
import type {
  CatalogWarning,
  DocumentCardDto,
  DocumentDto,
  DocumentCatalogError,
  DocumentRepository,
  DocumentSearch,
  LinkDocumentsInput,
  Page,
} from '../../ports/catalog-repositories';
import type { ReferenceQuery } from '../../references/reference-query';
import type { DocumentTypeQuery } from '../../document-types/ports';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;
const DOCUMENT_REGISTER_KIND = 'DOCUMENT_REGISTER';
const duplicateWarning: CatalogWarning = {
  code: 'POSSIBLE_DUPLICATE_DOCUMENT',
  message: 'Можливий дублікат документа',
};

function documentNotFound(id: string): DocumentCatalogError {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Документ не знайдено',
    recordType: 'DOCUMENT',
    recordId: id,
  };
}

type SaveDocumentOutput = {
  readonly document: DocumentDto;
  readonly warnings: readonly CatalogWarning[];
};

function withWarnings(
  saveResult: Awaited<ReturnType<DocumentRepository['create']>>,
): Result<SaveDocumentOutput, DocumentCatalogError> {
  if (!saveResult.ok) {
    return saveResult;
  }
  return ok({
    document: saveResult.value.document,
    warnings: saveResult.value.possibleDuplicate ? [duplicateWarning] : [],
  });
}

function normalizeSearch(query: DocumentSearch): DocumentSearch {
  const requestedLimit = Number.isFinite(query.limit)
    ? (query.limit ?? DEFAULT_PAGE_LIMIT)
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? (query.offset ?? 0) : 0;
  return {
    ...query,
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
    ...(query.documentTypeIds === undefined
      ? {}
      : { documentTypeIds: [...new Set(query.documentTypeIds)] }),
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
}

export class ManageDocuments {
  public constructor(
    private readonly repository: DocumentRepository,
    private readonly documentTypes: DocumentTypeQuery,
    private readonly references: ReferenceQuery,
  ) {}

  public list(query: DocumentSearch): Promise<Page<DocumentDto>> {
    return this.repository.list(normalizeSearch(query));
  }

  public getCard(id: string): Promise<DocumentCardDto | null> {
    return this.repository.getCard(id);
  }

  public async create(
    input: DocumentInput,
  ): Promise<Result<SaveDocumentOutput, DocumentCatalogError>> {
    const validated = this.validate(input);
    if (!validated.ok) {
      return validated;
    }
    const registerSelectable = await this.assertRegisterSelectable(
      validated.value.registerId,
      null,
    );
    if (!registerSelectable.ok) {
      return registerSelectable;
    }
    return withWarnings(await this.repository.create(validated.value));
  }

  /**
   * Edits the requisites and registration only. Status and the signature flag have
   * their own commands (`setStatus`, `setSigned`), so a stale form can never carry
   * an outdated status back into the document.
   */
  public async update(
    id: string,
    input: DocumentDetails,
  ): Promise<Result<SaveDocumentOutput, DocumentCatalogError>> {
    const requirements = this.requirementsOf(input.documentTypeId);
    if (!requirements.ok) {
      return requirements;
    }
    const validated = validateDocumentDetails(input, requirements.value);
    if (!validated.ok) {
      return validated;
    }
    const current = await this.repository.getCard(id);
    if (!current) {
      return err(documentNotFound(id));
    }
    const registerSelectable = await this.assertRegisterSelectable(
      validated.value.registerId,
      current.registerId,
    );
    if (!registerSelectable.ok) {
      return registerSelectable;
    }
    return withWarnings(await this.repository.update(id, validated.value));
  }

  /**
   * A register already stored on a document is never revalidated by this check: decision 4
   * keeps a deactivated register on a document that already had it, so editing an unrelated
   * field never fails because someone deactivated the register later. Only a newly chosen
   * register — different from what is already stored — is checked for existence and activity.
   */
  private async assertRegisterSelectable(
    registerId: string | null,
    storedRegisterId: string | null,
  ): Promise<Result<void, DocumentCatalogError>> {
    if (registerId === null || registerId === storedRegisterId) {
      return ok(undefined);
    }
    const register = await this.references.get(DOCUMENT_REGISTER_KIND, registerId);
    if (!register) {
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

  public setStatus(
    id: string,
    statusId: string,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    if (statusId.trim().length === 0) {
      return Promise.resolve(
        err({
          code: 'DOCUMENT_STATUS_REQUIRED',
          message: 'Статус документа є обов’язковим',
        }),
      );
    }
    return this.repository.setStatus(id, statusId.trim());
  }

  /** A draft also blocks deletion: losing the basis document would change its content. */
  public async delete(id: string): Promise<Result<void, DocumentCatalogError>> {
    if (!(await this.repository.getCard(id))) {
      return err(documentNotFound(id));
    }
    const operationCount = await this.repository.countReferencingOperations(id);
    if (operationCount > 0) {
      return err({
        code: 'DOCUMENT_HAS_OPERATIONS',
        message: 'Документ є підставою операцій — спершу видаліть їх або змініть підставу',
        operationCount,
      });
    }
    return this.repository.delete(id);
  }

  public setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    return this.repository.setSigned(id, isSigned);
  }

  private validate(input: DocumentInput): Result<DocumentInput, DocumentCatalogError> {
    const requirements = this.requirementsOf(input.documentTypeId);
    if (!requirements.ok) {
      return requirements;
    }
    return validateDocumentInput(input, requirements.value);
  }

  private requirementsOf(
    documentTypeId: string,
  ): Result<DocumentTypeRequirements, DocumentCatalogError> {
    const documentType = this.documentTypes.find(documentTypeId);
    if (!documentType.ok) {
      return err({
        code: 'DOCUMENT_TYPE_NOT_FOUND',
        message: 'Тип документа не знайдено',
      });
    }
    return ok({
      requiresNumber: documentType.value.requiresNumber,
      requiresDocumentDate: documentType.value.requiresDocumentDate,
      requiresRegister: documentType.value.requiresRegister,
      requiresRegisterEntryNumber: documentType.value.requiresRegisterEntryNumber,
    });
  }

  public linkDocuments(input: LinkDocumentsInput): Promise<Result<void, DocumentCatalogError>> {
    if (input.sourceDocumentId === input.targetDocumentId) {
      return Promise.resolve(
        err({
          code: 'DOCUMENT_LINK_INVALID',
          message: 'Документ не можна пов’язати із самим собою',
        }),
      );
    }
    return this.repository.linkDocuments(input);
  }

  public unlinkDocuments(input: LinkDocumentsInput): Promise<Result<void, DocumentCatalogError>> {
    return this.repository.unlinkDocuments(input);
  }
}
