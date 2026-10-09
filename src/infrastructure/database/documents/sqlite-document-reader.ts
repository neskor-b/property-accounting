import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentListQuery, DocumentReader } from '../../../application/documents/ports';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { selectDocumentCard, selectDocumentPage } from './select-documents';

/** SQLite `DocumentReader`; a storage error becomes `StorageFailure`. */
export class SqliteDocumentReader implements DocumentReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {
    this.sqlite.function('catalog_casefold', { deterministic: true }, (value: unknown) =>
      value === null ? null : String(value).toLocaleLowerCase('uk-UA'),
    );
  }

  public list(query: DocumentListQuery) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const page = selectDocumentPage(this.sqlite, query);
        return { ...page, limit: query.limit, offset: query.offset };
      },
    });
  }

  public getCard(id: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => selectDocumentCard(this.sqlite, id),
    });
  }
}
