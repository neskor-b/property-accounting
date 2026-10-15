import { queryOptions, useQuery } from '@tanstack/react-query';
import type { DataQualityReportDto } from '../../../shared/data-quality/contract';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

const dataQualityKeys = {
  all: ['data-quality'] as const,
  report: () => [...dataQualityKeys.all, 'report'] as const,
};

/** The report is stale at once, so every opening of the screen reads it afresh. */
export function useDataQualityReportQuery() {
  return useQuery(
    queryOptions({
      queryKey: dataQualityKeys.report(),
      queryFn: (): Promise<DataQualityReportDto> =>
        invokeAccountingApi(
          () => window.accountingApi.dataQuality.report(),
          'Не вдалося виконати перевірку даних',
        ),
    }),
  );
}
