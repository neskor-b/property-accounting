import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query';
import type { HomeDashboardDto } from '../../../shared/home/contract';

import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

const homeKeys = {
  all: ['home'] as const,
  dashboard: () => [...homeKeys.all, 'dashboard'] as const,
};

export function useHomeDashboardQuery() {
  return useQuery(
    queryOptions({
      queryKey: homeKeys.dashboard(),
      queryFn: (): Promise<HomeDashboardDto> =>
        invokeAccountingApi(
          () => window.accountingApi.home.getDashboard(),
          'Не вдалося завантажити головну сторінку',
        ),
    }),
  );
}

export async function invalidateHome(queryClient: QueryClient): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: homeKeys.all });
}
