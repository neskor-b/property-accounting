import { err, type Result } from '../../../domain/result';
import type {
  DocumentTypeStatusDto,
  ReferenceDto,
  ReferenceKind,
  ReferenceError,
  ReferenceRepository,
  SetDocumentTypeStatusFinalityInput,
} from '../../ports/catalog-repositories';

function validateName(name: string): Result<string, ReferenceError> {
  const normalized = name.trim();
  if (normalized.length === 0) {
    return err({
      code: 'REFERENCE_NAME_REQUIRED',
      message: 'Назва довідникового запису є обов’язковою',
    });
  }
  return { ok: true, value: normalized };
}

export class ManageReferences {
  public constructor(private readonly repository: ReferenceRepository) {}

  public listLocations(includeInactive = false): Promise<readonly ReferenceDto[]> {
    return this.repository.list('LOCATION', includeInactive);
  }

  public listResponsiblePeople(
    includeInactive = false,
  ): Promise<readonly ReferenceDto[]> {
    return this.repository.list('RESPONSIBLE_PERSON', includeInactive);
  }

  public listDocumentTypes(
    includeInactive = false,
  ): Promise<readonly ReferenceDto[]> {
    return this.repository.list('DOCUMENT_TYPE', includeInactive);
  }

  public listStatuses(includeInactive = false): Promise<readonly ReferenceDto[]> {
    return this.repository.list('STATUS', includeInactive);
  }

  public createLocation(name: string): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.create('LOCATION', name);
  }

  public createResponsiblePerson(
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.create('RESPONSIBLE_PERSON', name);
  }

  public createDocumentType(
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.create('DOCUMENT_TYPE', name);
  }

  public createStatus(name: string): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.create('STATUS', name);
  }

  public updateLocation(
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.update('LOCATION', id, name);
  }

  public updateResponsiblePerson(
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.update('RESPONSIBLE_PERSON', id, name);
  }

  public updateDocumentType(
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.update('DOCUMENT_TYPE', id, name);
  }

  public updateStatus(
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    return this.update('STATUS', id, name);
  }

  public deactivateLocation(id: string): Promise<Result<void, ReferenceError>> {
    return this.repository.deactivate('LOCATION', id);
  }

  public deactivateResponsiblePerson(
    id: string,
  ): Promise<Result<void, ReferenceError>> {
    return this.repository.deactivate('RESPONSIBLE_PERSON', id);
  }

  public deactivateDocumentType(
    id: string,
  ): Promise<Result<void, ReferenceError>> {
    return this.repository.deactivate('DOCUMENT_TYPE', id);
  }

  public deactivateStatus(id: string): Promise<Result<void, ReferenceError>> {
    return this.repository.deactivate('STATUS', id);
  }

  public setDocumentTypeStatusOrder(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Promise<Result<readonly DocumentTypeStatusDto[], ReferenceError>> {
    if (new Set(statusIds).size !== statusIds.length) {
      return Promise.resolve(
        err({
          code: 'DUPLICATE_STATUS_CONFIGURATION',
          message: 'Статус не можна додати до типу документа двічі',
        }),
      );
    }
    return this.repository.replaceDocumentTypeStatusOrder(
      documentTypeId,
      statusIds,
    );
  }

  public listDocumentTypeStatuses(
    documentTypeId: string,
    includeInactive = false,
  ): Promise<readonly DocumentTypeStatusDto[]> {
    return this.repository.listDocumentTypeStatuses(
      documentTypeId,
      includeInactive,
    );
  }

  public setDocumentTypeStatusFinality(
    input: SetDocumentTypeStatusFinalityInput,
  ): Promise<Result<DocumentTypeStatusDto, ReferenceError>> {
    return this.repository.setDocumentTypeStatusFinality(input);
  }

  private create(
    kind: ReferenceKind,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    const validation = validateName(name);
    return validation.ok
      ? this.repository.create(kind, validation.value)
      : Promise.resolve(validation);
  }

  private update(
    kind: ReferenceKind,
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    const validation = validateName(name);
    return validation.ok
      ? this.repository.update(kind, id, validation.value)
      : Promise.resolve(validation);
  }
}
