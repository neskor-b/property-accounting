import { useMutation } from '@tanstack/react-query';
import { invokeAccountingApi } from '../../../renderer/lib/invoke-accounting-api';

export function useRebuildBalancesMutation() {
  return useMutation({
    mutationFn: () => invokeAccountingApi(
      () => window.accountingApi.data.rebuildBalances(),
      'Не вдалося відновити залишки',
    ),
    retry: false,
  });
}
