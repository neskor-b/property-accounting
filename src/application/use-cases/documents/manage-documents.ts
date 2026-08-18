import {
  validateDocumentDetails,
  validateDocumentInput,
  type DocumentDetails,
  type DocumentInput,
} from '../../../domain/documents';
import type { DocumentTypeRequirements } from '../../../domain/document-types';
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
import type { DocumentTypeQuery } from '../../ports/document-type-repository';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;
const duplicateWarning: CatalogWarning = {
  code: 'POSSIBLE_DUPLICATE_DOCUMENT',
  message: 'Можливий дублікат документа',
};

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
    ? query.limit ?? DEFAULT_PAGE_LIMIT
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? query.offset ?? 0 : 0;
  return {
    ...query,
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
  };
}

export class ManageDocuments {
  public constructor(
    private readonly repository: DocumentRepository,
    private readonly documentTypes: DocumentTypeQuery,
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
    return withWarnings(await this.repository.update(id, validated.value));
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

  public setSigned(
    id: string,
    isSigned: boolean,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    return this.repository.setSigned(id, isSigned);
  }

  private validate(
    input: DocumentInput,
  ): Result<DocumentInput, DocumentCatalogError> {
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

  public linkDocuments(
    input: LinkDocumentsInput,
  ): Promise<Result<void, DocumentCatalogError>> {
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

}
