import { queryOptions, useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';
import type {
  HomeAnalyticsExportOutcomeDto,
  HomeAnalyticsExportRequest,
  HomeRelationshipsRequest,
} from '../../../shared/home/contract';

const homeKeys = {
  all: ['home'] as const,
  overview: ['home', 'overview', 'location-tree'] as const,
  relationships: (request: HomeRelationshipsRequest) =>
    [
      ...homeKeys.all,
      'relationships',
      request.primaryDimension,
      request.secondaryDimension,
    ] as const,
  reminders: ['home', 'reminders'] as const,
  recent: ['home', 'recent'] as const,
  health: ['home', 'health'] as const,
};
/** Summary and distributions share one snapshot; other sections remain independent. */
export function useHomeOverviewQuery() {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.overview,
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.home.getOverview({}),
          'Не вдалося завантажити огляд',
        ),
    }),
  );
}
/** Loads exactly one relationship pair only while its analytics mode is active. */
export function useHomeRelationshipsQuery(request: HomeRelationshipsRequest, enabled: boolean) {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.relationships(request),
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.home.getRelationships(request),
          "Не вдалося завантажити зв'язки залишків",
        ),
      enabled,
    }),
  );
}
/** Reminder failure never hides stock figures. */
export function useHomeRemindersQuery() {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.reminders,
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.home.getReminders({}),
          'Не вдалося завантажити нагадування',
        ),
    }),
  );
}
/** Recent entries are a separate, creation-ordered read. */
export function useHomeRecentOperationsQuery() {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.recent,
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.home.getRecentOperations({}),
          'Не вдалося завантажити останні операції',
        ),
    }),
  );
}
/** Journal health confirms figures only after a successful current check. */
export function useHomeBalanceHealthQuery() {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.health,
      queryFn: () =>
        invokeAccountingApi(
          () => window.accountingApi.home.getBalanceHealth({}),
          'Не вдалося перевірити стан журналу',
        ),
    }),
  );
}
/** Writes the on-screen analytics selection; resolves `CANCELLED` when the save dialog was dismissed. Changes nothing cached. */
export function useExportBalanceAnalyticsMutation() {
  return useMutation({
    mutationFn: (request: HomeAnalyticsExportRequest): Promise<HomeAnalyticsExportOutcomeDto> =>
      invokeAccountingApi(
        () => window.accountingApi.home.exportAnalytics(request),
        'Не вдалося експортувати аналітику залишків',
      ),
    meta: { changesData: false },
  });
}

/** Opens a file this session wrote, or shows it in its folder; main refuses any other path. */
export function useOpenHomeExportMutation() {
  return useMutation({
    mutationFn: (filePath: string) =>
      invokeAccountingApi(
        () => window.accountingApi.inventory.openExport({ filePath }),
        'Не вдалося відкрити файл',
      ),
    meta: { changesData: false },
  });
}

/** Invalidates all home sections after a mutation owned by another feature. */
export async function invalidateHome(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: homeKeys.all });
}
