import { App as AntdApp } from 'antd';
import { useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useFailureToast } from '../../../renderer/lib/notifications';
import type {
  ExcelInspectRequest,
  ImportOpenedFileDto,
} from '../../../shared/excel-import/contract';
import { useInspectFileMutation } from '../api/excel-import-api';
import { noDecisions, type ImportFormValues } from './import-form';

export type StatementSource = {
  /** The open file; `undefined` until one is chosen. */
  readonly file: ImportOpenedFileDto | undefined;
  readonly isOpening: boolean;
  readonly chooseFile: () => Promise<void>;
  /** Re-reads with another sheet: the mapping is guessed anew and decisions are cleared. */
  readonly changeSheet: (sheet: string) => Promise<void>;
  readonly changeHeaderRow: (headerRow: number) => Promise<void>;
  /** Re-reads the same sheet after the user edited the file: mapping and decisions stay. */
  readonly reread: () => Promise<void>;
};

/**
 * Owns the file the user picked and its description, and writes what a choice implies into the
 * surrounding form: a new file or sheet resets mapping and decisions to the guess, a re-read
 * keeps them and warns when the number of rows changed under them.
 */
export function useStatementSource(): StatementSource {
  const { getValues, setValue } = useFormContext<ImportFormValues>();
  const { notification } = AntdApp.useApp();
  const failureToast = useFailureToast();
  const inspect = useInspectFileMutation();
  const [file, setFile] = useState<ImportOpenedFileDto | undefined>(undefined);

  async function open(request: ExcelInspectRequest, keepSettings: boolean): Promise<void> {
    try {
      const outcome = await inspect.mutateAsync(request);
      if (outcome.status === 'CANCELLED') return;
      const previousRows = file?.sheets.find((sheet) => sheet.name === outcome.sheet)?.rowCount;
      const currentRows = outcome.sheets.find((sheet) => sheet.name === outcome.sheet)?.rowCount;
      setFile(outcome);
      setValue('filePath', outcome.filePath);
      setValue('sheet', outcome.sheet);
      setValue('headerRow', outcome.headerRow);
      if (!keepSettings) {
        setValue('mapping', outcome.suggestedMapping);
        setValue('decisions', noDecisions);
        setValue('overrides', []);
      } else if (previousRows !== undefined && previousRows !== currentRows) {
        notification.warning({
          key: 'excel-import:rows-changed',
          title: 'Кількість рядків у файлі змінилася',
          description: 'Рішення прив’язані до номерів рядків, тому частина з них могла збитися.',
        });
      }
    } catch (error) {
      failureToast('Не вдалося відкрити файл')(error);
    }
  }

  return {
    file,
    isOpening: inspect.isPending,
    chooseFile: () => open({ filePath: null, sheet: null, headerRow: null }, false),
    changeSheet: (sheet) =>
      open({ filePath: getValues('filePath'), sheet, headerRow: null }, false),
    changeHeaderRow: (headerRow) =>
      open({ filePath: getValues('filePath'), sheet: getValues('sheet'), headerRow }, false),
    reread: () =>
      open(
        {
          filePath: getValues('filePath'),
          sheet: getValues('sheet'),
          headerRow: getValues('headerRow'),
        },
        true,
      ),
  };
}
