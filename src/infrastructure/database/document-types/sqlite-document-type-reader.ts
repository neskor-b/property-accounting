import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentTypeReader } from '../../../application/document-types/ports';
import { err, ok } from '../../../domain/result';
import { readOrStorageFailure } from '../read-or-storage-failure';
import {
  selectDocumentType,
  selectDocumentTypeOfDocument,
  selectDocumentTypes,
  selectStatusRoute,
} from './select-document-types';

/** SQLite `DocumentTypeReader`; a storage error becomes `StorageFailure`. */
export class SqliteDocumentTypeReader implements DocumentTypeReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public find(documentTypeId: string) {
    const read = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectDocumentType(this.sqlite, documentTypeId),
    });
    if (!read.ok) return read;
    return read.value === null
      ? err({
          code: 'DOCUMENT_TYPE_NOT_FOUND' as const,
          message: 'Тип документа не знайдено',
          documentTypeId,
        })
      : ok(read.value);
  }

  public findByDocument(documentId: string) {
    const read = readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectDocumentTypeOfDocument(this.sqlite, documentId),
    });
    if (!read.ok) return read;
    return read.value === null
      ? err({
          code: 'DOCUMENT_NOT_FOUND' as const,
          message: 'Документ не знайдено',
          documentId,
        })
      : ok(read.value);
  }

  public list(input: { readonly includeInactive: boolean }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectDocumentTypes(this.sqlite, input.includeInactive),
    });
  }

  public listStatuses(input: {
    readonly documentTypeId: string;
    readonly includeInactive: boolean;
  }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectStatusRoute(this.sqlite, input),
    });
  }
}
