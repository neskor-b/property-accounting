import type BetterSqlite3 from 'better-sqlite3';
import type { BasisDocumentLinks } from '../../../application/operations/ports';

/**
 * SQLite `BasisDocumentLinks` over `document_links`, inside the caller's transaction. A pair
 * already linked in either direction is left as it is; nothing is ever removed.
 */
export class SqliteBasisDocumentLinks implements BasisDocumentLinks<BetterSqlite3.Database> {
  public linkAll(
    transaction: BetterSqlite3.Database,
    input: { readonly documentIds: readonly string[]; readonly at: string },
  ): void {
    const link = transaction.prepare(
      `INSERT INTO document_links (source_document_id, target_document_id, created_at)
       SELECT @source, @target, @at
       WHERE NOT EXISTS (
         SELECT 1 FROM document_links
         WHERE (source_document_id = @source AND target_document_id = @target)
            OR (source_document_id = @target AND target_document_id = @source)
       )`,
    );
    const { documentIds, at } = input;
    documentIds.forEach((source, index) => {
      for (const target of documentIds.slice(index + 1)) link.run({ source, target, at });
    });
  }
}
