import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRebuildBalancesMutation } from '../../../features/data';
import { invalidateHome } from '../../../features/home';
import { BalanceRebuildContext } from '../../lib/balance-rebuild';

export function BalanceRebuildProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const mutation = useRebuildBalancesMutation();
  return <BalanceRebuildContext.Provider value={{
    rebuild: async () => {
      await mutation.mutateAsync();
      await invalidateHome(queryClient);
    },
    isPending: mutation.isPending,
    error: mutation.error,
  }}>{children}</BalanceRebuildContext.Provider>;
}
