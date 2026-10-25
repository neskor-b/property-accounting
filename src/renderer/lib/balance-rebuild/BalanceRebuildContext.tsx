import { createContext, useContext } from 'react';

export type BalanceRebuildCapability = {
  /** `CANCELLED` when the user declined the backup step and nothing was rebuilt; failures throw. */
  readonly rebuild: () => Promise<'REBUILT' | 'CANCELLED'>;
  readonly isPending: boolean;
};

export const BalanceRebuildContext = createContext<BalanceRebuildCapability | null>(null);

export function useBalanceRebuild(): BalanceRebuildCapability {
  const capability = useContext(BalanceRebuildContext);
  if (capability === null) throw new Error('Balance rebuild provider is missing');
  return capability;
}
