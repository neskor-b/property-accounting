import {
  normalizeDocumentTypeName,
  validateStatusRoute,
  type DocumentTypeRequirements,
} from '../../../domain/document-types';
import { err, type Result } from '../../../domain/result';
import type { AppError } from '../../ports/operation-repository';
import type {
  CreateDocumentTypeInput,
  DocumentTypeAdministration,
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../ports/document-type-repository';

/**
 * Tier 2. The document type is the configurable justification of a movement.
 * `causesMovement` is deliberately locked once the type has backed a posted
 * operation: history would otherwise point at a document that cannot move
 * property.
 */
export class ManageDocumentTypes {
  public constructor(
    private readonly repository: DocumentTypeAdministration,
  ) {}

  public list(
    includeInactive: boolean,
  ): Result<readonly DocumentTypeDto[], AppError> {
    return this.repository.list(includeInactive);
  }

  public create(
    input: CreateDocumentTypeInput,
  ): Result<DocumentTypeDto, AppError> {
    const name = normalizeDocumentTypeName(input.name);
    if (!name.ok) {
      return err(name.error);
    }
    return this.repository.create({ ...input, name: name.value });
  }

  public rename(
    documentTypeId: string,
    name: string,
  ): Result<DocumentTypeDto, AppError> {
    const normalized = normalizeDocumentTypeName(name);
    if (!normalized.ok) {
      return err(normalized.error);
    }
    return this.repository.rename(documentTypeId, normalized.value);
  }

  public setRequirements(
    documentTypeId: string,
    requirements: DocumentTypeRequirements,
  ): Result<DocumentTypeDto, AppError> {
    return this.repository.setRequirements(documentTypeId, requirements);
  }

  public setCausesMovement(
    documentTypeId: string,
    causesMovement: boolean,
  ): Result<DocumentTypeDto, AppError> {
    if (causesMovement) {
      return this.repository.setCausesMovement(documentTypeId, true);
    }
    const used = this.repository.hasPostedBasisOperations(documentTypeId);
    if (!used.ok) {
      return used;
    }
    if (used.value) {
      return err({
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Документ цього типу вже є підставою проведеної операції, тому вимкнути цю можливість не можна',
        documentTypeId,
      });
    }
    return this.repository.setCausesMovement(documentTypeId, false);
  }

  public deactivate(
    documentTypeId: string,
  ): Result<DocumentTypeDto, AppError> {
    return this.repository.deactivate(documentTypeId);
  }

  public listStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    return this.repository.listStatuses(documentTypeId, includeInactive);
  }

  public replaceStatusRoute(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Result<readonly DocumentTypeStatusDto[], AppError> {
    const route = validateStatusRoute(statusIds);
    if (!route.ok) {
      return err(route.error);
    }
    return this.repository.replaceStatusRoute(documentTypeId, route.value);
  }

  public setStatusFinality(input: {
    readonly documentTypeId: string;
    readonly statusId: string;
    readonly isFinal: boolean;
  }): Result<DocumentTypeStatusDto, AppError> {
    return this.repository.setStatusFinality(input);
  }
}
