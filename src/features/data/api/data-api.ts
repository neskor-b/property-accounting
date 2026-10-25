import { queryOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  BackupOutcomeDto,
  DataIntegrityReportDto,
  DatabaseLocationDto,
  DatabaseReplacementOutcomeDto,
} from '../../../shared/data/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

type BackupChoice = {
  readonly createBackup: boolean;
  readonly suggestedDirectory: string | null;
};

const dataKeys = {
  all: ['data'] as const,
  location: () => [...dataKeys.all, 'location'] as const,
  integrity: () => [...dataKeys.all, 'integrity'] as const,
};

export function useDatabaseLocationQuery() {
  return useQuery(
    queryOptions({
      queryKey: dataKeys.location(),
      queryFn: (): Promise<DatabaseLocationDto> =>
        invokeAccountingApi(
          () => window.accountingApi.data.getLocation(),
          'Не вдалося визначити розташування бази даних',
        ),
      staleTime: Number.POSITIVE_INFINITY,
    }),
  );
}

export function useRevealDatabaseMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.revealDatabase(),
        'Не вдалося показати файл бази в теці',
      ),
  });
}

export function useCreateBackupMutation() {
  return useMutation({
    mutationFn: (suggestedDirectory: string | null): Promise<BackupOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createBackup({ suggestedDirectory }),
        'Не вдалося створити резервну копію',
      ),
  });
}

export function useRestoreBackupMutation() {
  return useMutation({
    mutationFn: (request: BackupChoice): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.restoreBackup(request),
        'Не вдалося відновити резервну копію',
      ),
  });
}

export function useCreateDatabaseMutation() {
  return useMutation({
    mutationFn: (request: BackupChoice): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createDatabase(request),
        'Не вдалося створити нову базу',
      ),
  });
}

export function useRelaunchMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.relaunch(),
        'Не вдалося перезапустити застосунок',
      ),
  });
}

/**
 * The report is read only after a click: an integrity check is a user action,
 * not a side effect of opening the screen. Once it has been started the query
 * becomes an ordinary active query, so invalidation after restoring balances
 * refreshes the shown report by itself.
 */
export function useDataIntegrityQuery(options: { readonly enabled: boolean }) {
  return useQuery(
    queryOptions({
      queryKey: dataKeys.integrity(),
      queryFn: (): Promise<DataIntegrityReportDto> =>
        invokeAccountingApi(
          () => window.accountingApi.data.checkIntegrity(),
          'Не вдалося перевірити цілісність даних',
        ),
      enabled: options.enabled,
    }),
  );
}

export async function invalidateDataIntegrity(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: dataKeys.integrity() });
}
