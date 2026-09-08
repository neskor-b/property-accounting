import { queryOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  BackupOutcomeDto,
  DataIntegrityReportDto,
  DatabaseLocationDto,
  DatabaseReplacementOutcomeDto,
} from '../../../shared/contracts';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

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
      retry: false,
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
    retry: false,
  });
}

export function useCreateBackupMutation() {
  return useMutation({
    mutationFn: (): Promise<BackupOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createBackup(),
        'Не вдалося створити резервну копію',
      ),
    retry: false,
  });
}

export function useRestoreBackupMutation() {
  return useMutation({
    mutationFn: (): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.restoreBackup(),
        'Не вдалося відновити резервну копію',
      ),
    retry: false,
  });
}

export function useCreateDatabaseMutation() {
  return useMutation({
    mutationFn: (createBackup: boolean): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createDatabase(createBackup),
        'Не вдалося створити нову базу',
      ),
    retry: false,
  });
}

export function useRelaunchMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.relaunch(),
        'Не вдалося перезапустити застосунок',
      ),
    retry: false,
  });
}

/**
 * Звіт читається лише після натискання: перевірка цілісності — дія
 * користувача, а не побічний ефект відкриття екрана. Щойно її запустили,
 * запит стає звичайним активним запитом, тож інвалідація після відновлення
 * залишків оновлює показаний звіт сама.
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
      retry: false,
    }),
  );
}

export async function invalidateDataIntegrity(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: dataKeys.integrity() });
}
