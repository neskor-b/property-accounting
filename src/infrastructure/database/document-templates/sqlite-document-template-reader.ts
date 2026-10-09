import type BetterSqlite3 from 'better-sqlite3';
import type { DocumentTemplateReader, GeneratedDocumentSearch } from '../../../application/document-templates/ports';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { templateFind, templateFindSummary, templateList, templateListFieldKinds, templateListFieldCases, templateListRoles, templateListFieldRoles } from './sqlite-template-records';
import { generatedFind, generatedList } from './sqlite-generated-records';

/** Reads stored template records; SQLite failures become typed storage refusals. */
export class SqliteDocumentTemplateReader implements DocumentTemplateReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}
  public findTemplate(id: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => templateFind(this.sqlite, { id }),
    });
  }
  public findSummary(id: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => templateFindSummary(this.sqlite, { id }),
    });
  }
  public listTemplates() {
    return readOrStorageFailure({ sqlite: this.sqlite, read: () => templateList(this.sqlite) });
  }
  public findGenerated(id: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => generatedFind(this.sqlite, { id }),
    });
  }
  public listGenerated(search: GeneratedDocumentSearch) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => generatedList(this.sqlite, { search }),
    });
  }
  public settings(id: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => ({
        listFieldKinds: templateListFieldKinds(this.sqlite, { templateId: id }),
        listFieldCases: templateListFieldCases(this.sqlite, { templateId: id }),
        listRoles: templateListRoles(this.sqlite, { templateId: id }),
        listFieldRoles: templateListFieldRoles(this.sqlite, { templateId: id }),
      }),
    });
  }
}
