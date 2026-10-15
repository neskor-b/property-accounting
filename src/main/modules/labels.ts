import { LabelSheetExport } from '../../application/labels/label-sheet-export';
import { SqliteInventoryReader } from '../../infrastructure/database/inventory/sqlite-inventory-reader';
import { PdfLabelSheetWriter } from '../../infrastructure/labels/pdf-label-sheet-writer';
import { labelsChannels } from '../../shared/labels/contract';
import type { Handle } from '../ipc/handle';
import type { ModuleContext } from './module-context';

/** What the `labels` channel calls: the sheet export and the file bookkeeping around it. */
export type LabelsModule = {
  readonly export: Pick<LabelSheetExport, 'execute'>;
  readonly files: {
    readonly chooseDestination: ModuleContext['dialogs']['chooseLabelsDestination'];
    readonly rememberExportedFile: ModuleContext['exportedFiles']['rememberExportedFile'];
  };
};

/** Wires the label export to the catalog reader, Chromium printing and the file system. */
export function createLabelsModule(
  context: Pick<
    ModuleContext,
    'sqlite' | 'system' | 'dialogs' | 'fileAccess' | 'printing' | 'exportedFiles'
  >,
): LabelsModule {
  return {
    export: new LabelSheetExport(
      new SqliteInventoryReader(context.sqlite),
      new PdfLabelSheetWriter(context.printing.printHtmlToPdf, context.fileAccess.writeFile),
      context.system.today,
    ),
    files: {
      chooseDestination: context.dialogs.chooseLabelsDestination,
      rememberExportedFile: context.exportedFiles.rememberExportedFile,
    },
  };
}

/** Registers the one typed `labels` channel. */
export function registerLabelsIpc(handle: Handle, module: LabelsModule): void {
  handle(labelsChannels.generate, async (request) => {
    const generated = await module.export.execute({
      request,
      chooseDestination: module.files.chooseDestination,
    });
    // The allowlist is what lets the renderer ask the OS to open this file afterwards.
    if (generated.ok && generated.value.status === 'CREATED') {
      module.files.rememberExportedFile(generated.value.filePath);
    }
    return generated;
  });
}
