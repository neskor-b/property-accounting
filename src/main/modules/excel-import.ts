import type BetterSqlite3 from 'better-sqlite3';
import { ExcelImportCommands } from '../../application/excel-import/excel-import-commands';
import { ExcelImportInspection } from '../../application/excel-import/excel-import-inspection';
import { ExcelImportPreview } from '../../application/excel-import/excel-import-preview';
import { ExcelReconcile } from '../../application/excel-import/excel-reconcile';
import type { InventoryCommands } from '../../application/inventory/inventory-commands';
import type { OperationCommands } from '../../application/operations/operation-commands';
import { err, ok } from '../../domain/result';
import {
  SqliteExcelImportReader,
  SqliteExcelImportWriter,
} from '../../infrastructure/database/excel-import/sqlite-excel-import';
import { SqliteLocationAssignmentWriter } from '../../infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteOperationTypeReader } from '../../infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteReferenceStore } from '../../infrastructure/database/references/sqlite-reference-store';
import { createGeneratedNomenclatureNumber } from '../../infrastructure/excel-import/generated-nomenclature-number';
import { XlsxWorkbookReader } from '../../infrastructure/excel-import/xlsx-workbook-reader';
import { excelImportChannels } from '../../shared/excel-import/contract';
import type { PublicError } from '../../shared/ipc/result';
import type { Handle } from '../ipc/handle';
import type { ApplicationResult } from '../ipc/secure-handler';
import type { ModuleContext } from './module-context';

/**
 * What the four `excelImport` channels call. `files` is the session's list of statements the user
 * picked: a channel works only on a path this module handed out, so the renderer can never make
 * main read an arbitrary file.
 */
export type ExcelImportModule = {
  readonly inspection: Pick<ExcelImportInspection, 'inspect'>;
  readonly reconciliation: Pick<ExcelReconcile, 'reconcile'>;
  readonly preview: Pick<ExcelImportPreview, 'preview'>;
  readonly commands: Pick<ExcelImportCommands<BetterSqlite3.Database>, 'commit'>;
  readonly files: {
    readonly chooseSource: ModuleContext['dialogs']['chooseImportSource'];
    readonly isChosen: (filePath: string) => boolean;
    readonly remember: (filePath: string) => void;
  };
};

/** Wires the import to the `.xlsx` reader, the registry and the card and operation commands. */
export function createExcelImportModule(
  context: Pick<ModuleContext, 'sqlite' | 'transactions' | 'system' | 'dialogs'>,
  collaborators: {
    readonly inventory: Pick<
      InventoryCommands<BetterSqlite3.Database>,
      'createInTransaction' | 'enrichInTransaction'
    >;
    readonly operations: Pick<OperationCommands<BetterSqlite3.Database>, 'postWithin'>;
  },
): ExcelImportModule {
  const reader = new XlsxWorkbookReader();
  const registry = new SqliteExcelImportReader(context.sqlite);
  const chosen = new Set<string>();
  return {
    inspection: new ExcelImportInspection(reader),
    reconciliation: new ExcelReconcile(reader, registry),
    preview: new ExcelImportPreview(reader, registry),
    commands: new ExcelImportCommands({
      reader,
      transactions: context.transactions,
      writer: new SqliteExcelImportWriter(new SqliteReferenceStore(context.sqlite, context.system)),
      cards: collaborators.inventory,
      operations: collaborators.operations,
      operationTypes: new SqliteOperationTypeReader(context.sqlite),
      assignments: new SqliteLocationAssignmentWriter(),
      system: {
        createId: context.system.createId,
        createNomenclatureNumber: createGeneratedNomenclatureNumber,
      },
    }),
    files: {
      chooseSource: context.dialogs.chooseImportSource,
      isChosen: (filePath) => chosen.has(filePath),
      remember: (filePath) => {
        chosen.add(filePath);
      },
    },
  };
}

const notChosen: PublicError = {
  code: 'IMPORT_FILE_NOT_CHOSEN',
  message: 'Спершу оберіть файл відомості',
};

/** Registers the four typed `excelImport` channels; each works only on a file the user picked. */
export function registerExcelImportIpc(handle: Handle, module: ExcelImportModule): void {
  const { files } = module;
  const onChosen = <Value>(
    filePath: string,
    run: () => Promise<ApplicationResult<Value>>,
  ): Promise<ApplicationResult<Value>> =>
    files.isChosen(filePath) ? run() : Promise.resolve(err(notChosen));

  handle(excelImportChannels.inspect, async (request) => {
    let filePath = request.filePath;
    if (filePath === null) {
      filePath = await files.chooseSource();
      if (filePath === null) return ok({ status: 'CANCELLED' as const });
      files.remember(filePath);
    } else if (!files.isChosen(filePath)) {
      return err(notChosen);
    }
    return module.inspection.inspect({
      filePath,
      sheet: request.sheet,
      headerRow: request.headerRow,
    });
  });
  handle(excelImportChannels.reconcile, (request) =>
    onChosen(request.source.filePath, () => module.reconciliation.reconcile(request)),
  );
  handle(excelImportChannels.preview, (request) =>
    onChosen(request.source.filePath, () => module.preview.preview(request)),
  );
  handle(excelImportChannels.commit, (request) =>
    onChosen(request.source.filePath, () => module.commands.commit(request)),
  );
}
