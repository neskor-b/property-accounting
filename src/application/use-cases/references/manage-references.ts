import { err, type Result } from '../../../domain/result';
import type {
  ReferenceDto,
  ReferenceKind,
  ReferenceError,
  ReferenceRepository,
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

  public list(
    kind: ReferenceKind,
    includeInactive = false,
  ): Promise<readonly ReferenceDto[]> {
    return this.repository.list(kind, includeInactive);
  }

  public async create(
    kind: ReferenceKind,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    const validation = validateName(name);
    return validation.ok
      ? this.repository.create(kind, validation.value)
      : Promise.resolve(validation);
  }

  public async update(
    kind: ReferenceKind,
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    const validation = validateName(name);
    return validation.ok
      ? this.repository.update(kind, id, validation.value)
      : Promise.resolve(validation);
  }

  public deactivate(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<void, ReferenceError>> {
    return this.repository.deactivate(kind, id);
  }
}
