import { useMutation } from '@tanstack/react-query';
import type {
  LabelsGenerateOutcomeDto,
  LabelsGenerateRequest,
} from '../../../shared/labels/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

/** Builds the PDF; resolves `CANCELLED` when the save dialog was dismissed. Changes nothing cached. */
export function useGenerateLabelsMutation() {
  return useMutation({
    mutationFn: (request: LabelsGenerateRequest): Promise<LabelsGenerateOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.labels.generate(request),
        'Не вдалося сформувати етикетки',
      ),
    meta: { changesData: false },
  });
}

/** Opens a file this session wrote, or shows it in its folder; main refuses any other path. */
export function useOpenLabelsFileMutation() {
  return useMutation({
    mutationFn: (filePath: string) =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.openExport({ filePath }),
        'Не вдалося відкрити файл',
      ),
    meta: { changesData: false },
  });
}
