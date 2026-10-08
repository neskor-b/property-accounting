import type { Result } from '../../domain/result';
import type {
  PersonAttributeDto,
  ResponsiblePersonDto,
} from '../../shared/responsible-people/contract';
import type { StorageFailure } from '../storage-failure';
import type { ResponsiblePeopleReader } from './ports';

/** Screen reads of responsible people and their requisites; never writes. */
export class ResponsiblePeopleQueries {
  public constructor(private readonly reader: ResponsiblePeopleReader) {}

  public list(input: {
    includeInactive: boolean;
  }): Promise<Result<readonly ResponsiblePersonDto[], StorageFailure>> {
    return Promise.resolve(this.reader.listPeople(input));
  }

  /** Requisites in display order, including deactivated ones. */
  public listAttributes(): Promise<Result<readonly PersonAttributeDto[], StorageFailure>> {
    return Promise.resolve(this.reader.listAttributes());
  }
}
