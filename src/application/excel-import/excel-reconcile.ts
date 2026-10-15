import {
  reconcileStatement,
  type ReconcileResult,
} from '../../domain/excel-import/reconcile-statement';
import { readStatementRows } from '../../domain/excel-import/statement-rows';
import { err, ok, type Result } from '../../domain/result';
import type { ExcelReconcileRequest } from '../../shared/excel-import/contract';
import { importFailures, type ExcelImportFailure } from './failures';
import { loadStatementRows } from './load-statement';
import type { ExcelImportReader, WorkbookReader } from './ports';

/**
 * Compares a statement with the registry and writes nothing. An empty registry (no card at all,
 * archived ones included) has nothing to compare with and is refused.
 */
export class ExcelReconcile {
  public constructor(
    private readonly reader: WorkbookReader,
    private readonly registry: ExcelImportReader,
  ) {}

  public async reconcile(
    request: ExcelReconcileRequest,
  ): Promise<Result<ReconcileResult, ExcelImportFailure>> {
    const rows = await loadStatementRows(this.reader, request.source);
    if (!rows.ok) return rows;
    const catalog = this.registry.readCatalog();
    if (!catalog.ok) return catalog;
    if (catalog.value.cards.length === 0) return err(importFailures.registryEmpty);
    return ok(
      reconcileStatement({
        rows: readStatementRows({ rows: rows.value, mapping: request.mapping, overrides: [] }),
        mapping: request.mapping,
        catalog: catalog.value,
      }),
    );
  }
}
