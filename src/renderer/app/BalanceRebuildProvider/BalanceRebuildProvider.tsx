import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateDataIntegrity,
  useBackupGuard,
  useRebuildBalancesMutation,
} from '../../../features/data';
import { invalidateHome } from '../../../features/home';
import { invalidateAllInventory } from '../../../features/inventory';
import { invalidateAvailableBalances } from '../../../features/operations';
import { BalanceRebuildContext } from '../../lib/balance-rebuild';

export function BalanceRebuildProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const mutation = useRebuildBalancesMutation();
  const { guard } = useBackupGuard();
  return (
    <BalanceRebuildContext.Provider
      value={{
        rebuild: async () => {
          const outcome = await guard({
            reason: 'BALANCE_REBUILD',
            run: async () => {
              await mutation.mutateAsync();
              await Promise.all([
                invalidateHome(queryClient),
                invalidateAllInventory(queryClient),
                invalidateAvailableBalances(queryClient),
                invalidateDataIntegrity(queryClient),
              ]);
            },
          });
          return outcome === 'DONE' ? 'REBUILT' : 'CANCELLED';
        },
        isPending: mutation.isPending,
      }}
    >
      {children}
    </BalanceRebuildContext.Provider>
  );
}
