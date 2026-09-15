import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateDataIntegrity, useRebuildBalancesMutation } from '../../../features/data';
import { invalidateHome } from '../../../features/home';
import { invalidateAllInventory } from '../../../features/inventory';
import { invalidateAvailableBalances } from '../../../features/operations';
import { BalanceRebuildContext } from '../../lib/balance-rebuild';

export function BalanceRebuildProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const mutation = useRebuildBalancesMutation();
  return (
    <BalanceRebuildContext.Provider
      value={{
        rebuild: async () => {
          await mutation.mutateAsync();
          await Promise.all([
            invalidateHome(queryClient),
            invalidateAllInventory(queryClient),
            invalidateAvailableBalances(queryClient),
            invalidateDataIntegrity(queryClient),
          ]);
        },
        isPending: mutation.isPending,
      }}
    >
      {children}
    </BalanceRebuildContext.Provider>
  );
}
