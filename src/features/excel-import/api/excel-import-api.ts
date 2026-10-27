import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  ExcelImportRequest,
  ExcelInspectRequest,
  ExcelReconcileRequest,
  ImportCommitDto,
  ImportInspectOutcomeDto,
  ImportPreviewDto,
  ReconcileResult,
} from '../../../shared/excel-import/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import { invalidateAllInventory } from '../../inventory';
import { invalidateAvailableBalances, invalidateOperations } from '../../operations';
import { invalidateReferenceOptions } from '../../references';

// Private to the feature; the hooks are its API. `reconcile` and `preview` key on the whole
// request, so a changed mapping, decision or override is a different query.
const excelImportKeys = {
  all: ['excel-import'] as const,
  registry: () => [...excelImportKeys.all, 'registry'] as const,
  reconcile: (request: ExcelReconcileRequest | null) =>
    [...excelImportKeys.all, 'reconcile', request] as const,
  previews: () => [...excelImportKeys.all, 'preview'] as const,
  preview: (request: ExcelImportRequest | null) =>
    [...excelImportKeys.previews(), request] as const,
};

/**
 * Opens the file dialog (a `null` path) or re-reads the chosen file. A successful read refreshes
 * every excel-import query, the registry check included: the file on disk may have changed under
 * the same request.
 */
export function useInspectFileMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ExcelInspectRequest): Promise<ImportInspectOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.excelImport.inspect(request),
        'Не вдалося відкрити файл',
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: excelImportKeys.all }),
    meta: { changesData: false },
  });
}

/** `null` while the user has not asked for a reconciliation yet: nothing is read. */
export function useReconcileQuery(request: ExcelReconcileRequest | null) {
  return useQuery(
    queryOptions({
      queryKey: excelImportKeys.reconcile(request),
      queryFn:
        request === null
          ? skipToken
          : (): Promise<ReconcileResult> =>
              invokeAccountingApi(
                () => window.accountingApi.excelImport.reconcile(request),
                'Не вдалося звірити файл з обліком',
              ),
    }),
  );
}

/** The review of an import; keeps the previous result on screen while a decision recomputes it. */
export function useImportPreviewQuery(request: ExcelImportRequest | null) {
  return useQuery({
    ...queryOptions({
      queryKey: excelImportKeys.preview(request),
      queryFn:
        request === null
          ? skipToken
          : (): Promise<ImportPreviewDto> =>
              invokeAccountingApi(
                () => window.accountingApi.excelImport.preview(request),
                'Не вдалося підготувати перегляд імпорту',
              ),
    }),
    placeholderData: keepPreviousData,
  });
}

/** Whether the registry has no card at all (archived ones count), from the existing card search. */
export function useRegistryIsEmptyQuery() {
  return useQuery(
    queryOptions({
      queryKey: excelImportKeys.registry(),
      queryFn: async (): Promise<boolean> => {
        const page = await invokeAccountingApi(
          () =>
            window.accountingApi.inventory.search({
              query: '',
              limit: 1,
              offset: 0,
              state: 'ALL',
            }),
          'Не вдалося перевірити облік',
        );
        return page.items.length === 0;
      },
    }),
  );
}

/**
 * Writes the import; owns every cache it changes: created and enriched cards with the lists,
 * pickers and summaries that show them, balances, journal (the dashboard follows it) and the
 * reference catalogs an import or an enrichment may add to.
 */
export function useCommitImportMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: ExcelImportRequest): Promise<ImportCommitDto> =>
      invokeAccountingApi(
        () => window.accountingApi.excelImport.commit(request),
        'Не вдалося виконати імпорт',
      ),
    // A refused commit (decisions gone stale) leaves the screen with an old review.
    onError: () => queryClient.invalidateQueries({ queryKey: excelImportKeys.previews() }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: excelImportKeys.all }),
        invalidateAllInventory(queryClient),
        invalidateOperations(queryClient),
        invalidateAvailableBalances(queryClient),
        invalidateReferenceOptions(queryClient, 'LOCATION'),
        invalidateReferenceOptions(queryClient, 'RESPONSIBLE_PERSON'),
        invalidateReferenceOptions(queryClient, 'ACCOUNTING_BOOK'),
        invalidateReferenceOptions(queryClient, 'INVENTORY_CATEGORY'),
        invalidateReferenceOptions(queryClient, 'INVENTORY_SOURCE'),
      ]);
    },
  });
}
