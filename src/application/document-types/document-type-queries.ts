import type { Result } from '../../domain/result';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../shared/document-types/contract';
import type { StorageFailure } from '../storage-failure';
import type { DocumentTypeReader } from './ports';

/** Screen reads of document types and their status routes; never writes. */
export class DocumentTypeQueries {
  public constructor(private readonly reader: DocumentTypeReader) {}

  /** Active types only unless `includeInactive`, ordered by name. */
  public list(input: {
    includeInactive: boolean;
  }): Promise<Result<readonly DocumentTypeDto[], StorageFailure>> {
    return Promise.resolve(this.reader.list(input));
  }

  /** The route in order; deactivated statuses only when `includeInactive`. */
  public listStatuses(input: {
    documentTypeId: string;
    includeInactive: boolean;
  }): Promise<Result<readonly DocumentTypeStatusDto[], StorageFailure>> {
    return Promise.resolve(this.reader.listStatuses(input));
  }
}
