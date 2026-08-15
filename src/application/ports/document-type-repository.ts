import type { DocumentTypeRequirements } from '../../domain/document-types';
import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type DocumentTypeDto = {
  readonly id: string;
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requiresNumber: boolean;
  readonly requiresDocumentDate: boolean;
  readonly requiresRegister: boolean;
  readonly requiresRegisterEntryNumber: boolean;
  readonly isActive: boolean;
  readonly updatedAt: string;
};

export type DocumentTypeStatusDto = {
  readonly documentTypeId: string;
  readonly statusId: string;
  readonly statusName: string;
  readonly statusIsActive: boolean;
  readonly sortOrder: number;
  readonly isFinal: boolean;
};

export type CreateDocumentTypeInput = {
  readonly name: string;
  readonly causesMovement: boolean;
  readonly requirements: DocumentTypeRequirements;
};

export interface DocumentTypeQuery {
  find(documentTypeId: string): Result<DocumentTypeDto, AppError>;
  findByDocument(documentId: string): Result<DocumentTypeDto, AppError>;
}

export interface DocumentTypeAdministration {
  list(includeInactive: boolean): Result<readonly DocumentTypeDto[], AppError>;
  create(input: CreateDocumentTypeInput): Result<DocumentTypeDto, AppError>;
  rename(documentTypeId: string, name: string): Result<DocumentTypeDto, AppError>;
  setRequirements(
    documentTypeId: string,
    requirements: DocumentTypeRequirements,
  ): Result<DocumentTypeDto, AppError>;
  setCausesMovement(
    documentTypeId: string,
    causesMovement: boolean,
  ): Result<DocumentTypeDto, AppError>;
  deactivate(documentTypeId: string): Result<DocumentTypeDto, AppError>;
  hasPostedBasisOperations(documentTypeId: string): Result<boolean, AppError>;
  listStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Result<readonly DocumentTypeStatusDto[], AppError>;
  replaceStatusRoute(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Result<readonly DocumentTypeStatusDto[], AppError>;
  setStatusFinality(input: {
    readonly documentTypeId: string;
    readonly statusId: string;
    readonly isFinal: boolean;
  }): Result<DocumentTypeStatusDto, AppError>;
}

export type DocumentTypeRepository = DocumentTypeQuery & DocumentTypeAdministration;
