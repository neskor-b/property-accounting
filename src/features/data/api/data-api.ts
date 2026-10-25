import { queryOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  BackupOutcomeDto,
  DataIntegrityReportDto,
  DatabaseLocationDto,
  DatabaseReplacementOutcomeDto,
  UserRecordPresenceDto,
} from '../../../shared/data/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import {
  recordBackup,
  recordDatabaseReplaced,
  useBackupReminderLedger,
} from '../model/backup-reminder';

type BackupChoice = { readonly createBackup: boolean };

function recordReplacement(outcome: DatabaseReplacementOutcomeDto): void {
  if (outcome.status === 'REPLACED') {
    recordDatabaseReplaced({ now: new Date(), copyPath: outcome.emergencyCopy?.path ?? null });
  }
}

const dataKeys = {
  all: ['data'] as const,
  location: () => [...dataKeys.all, 'location'] as const,
  integrity: () => [...dataKeys.all, 'integrity'] as const,
  userRecordPresence: () => [...dataKeys.all, 'user-record-presence'] as const,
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
    meta: { changesData: false },
  });
}

/** The save dialog opens in the folder of the last copy; a created copy restarts the reminder term. */
export function useCreateBackupMutation() {
  const suggestedDirectory = useBackupReminderLedger().lastDirectory;
  return useMutation({
    mutationFn: (): Promise<BackupOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createBackup({ suggestedDirectory }),
        'Не вдалося створити резервну копію',
      ),
    onSuccess: (outcome) => {
      if (outcome.status === 'CREATED') {
        recordBackup({ createdAt: outcome.createdAt, path: outcome.path });
      }
    },
    meta: { changesData: false },
  });
}

/**
 * Dialogs open in the folder of the last copy; a replacement restarts the reminder term without
 * counting as a backup.
 */
export function useRestoreBackupMutation() {
  const suggestedDirectory = useBackupReminderLedger().lastDirectory;
  return useMutation({
    mutationFn: ({ createBackup }: BackupChoice): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.restoreBackup({ createBackup, suggestedDirectory }),
        'Не вдалося відновити резервну копію',
      ),
    onSuccess: recordReplacement,
    meta: { changesData: false },
  });
}

/** Same folder and reminder rules as `useRestoreBackupMutation`. */
export function useCreateDatabaseMutation() {
  const suggestedDirectory = useBackupReminderLedger().lastDirectory;
  return useMutation({
    mutationFn: ({ createBackup }: BackupChoice): Promise<DatabaseReplacementOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.data.createDatabase({ createBackup, suggestedDirectory }),
        'Не вдалося створити нову базу',
      ),
    onSuccess: recordReplacement,
    meta: { changesData: false },
  });
}

export function useRelaunchMutation() {
  return useMutation({
    mutationFn: () =>
      invokeAccountingApi(
        () => window.accountingApi.data.relaunch(),
        'Не вдалося перезапустити застосунок',
      ),
    meta: { changesData: false },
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

/**
 * Whether the working database holds anything the user entered, read fresh on every call. Any
 * failure counts as `true`, so a broken check asks about a backup instead of skipping the question.
 */
export async function fetchUserRecordPresence(queryClient: QueryClient): Promise<boolean> {
  try {
    const presence = await queryClient.fetchQuery({
      queryKey: dataKeys.userRecordPresence(),
      queryFn: (): Promise<UserRecordPresenceDto> =>
        invokeAccountingApi(
          () => window.accountingApi.data.getUserRecordPresence(),
          'Не вдалося перевірити, чи є дані в базі',
        ),
      staleTime: 0,
    });
    return presence.hasUserRecords;
  } catch {
    return true;
  }
}
