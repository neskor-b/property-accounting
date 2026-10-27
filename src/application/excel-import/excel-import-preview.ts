import type { ReferenceField } from '../../domain/excel-import/import-fields';
import { resolveImport } from '../../domain/excel-import/resolve-import';
import { ok, type Result } from '../../domain/result';
import type { ExcelImportRequest, ImportPreviewDto } from '../../shared/excel-import/contract';
import type { ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ExcelImportReader, WorkbookReader } from './ports';

/**
 * The import's review: the same `resolveImport` that `commit` runs, with the write plan left out.
 * Reads the file and the registry afresh on every call; nothing is remembered between calls.
 */
export class ExcelImportPreview {
  public constructor(
    private readonly reader: WorkbookReader,
    private readonly registry: ExcelImportReader,
  ) {}

  public async preview(
    request: ExcelImportRequest,
  ): Promise<Result<ImportPreviewDto, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.reader, request.source);
    if (!rows.ok) return rows;
    const catalog = this.registry.readCatalog();
    if (!catalog.ok) return catalog;
    const resolved = resolveImport({
      rows: rows.value,
      mapping: request.mapping,
      catalog: catalog.value,
      decisions: request.decisions,
      overrides: request.overrides,
      existingCardPolicy: request.parameters.existingCardPolicy,
    });
    const choicesOf = (field: ReferenceField) =>
      catalog.value.references[field]
        .filter((reference) => reference.isActive)
        .map((reference) => ({ id: reference.id, name: reference.name }));
    return ok({
      problems: resolved.problems,
      referenceProblems: resolved.referenceProblems,
      enrichments: resolved.enrichments,
      rejectedDecisions: resolved.rejectedDecisions,
      totals: resolved.totals,
      references: {
        LOCATION: choicesOf('LOCATION'),
        PERSON: choicesOf('PERSON'),
        BOOK: choicesOf('BOOK'),
        CATEGORY: choicesOf('CATEGORY'),
        SOURCE: choicesOf('SOURCE'),
      },
    });
  }
}
