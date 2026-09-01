import { createContext, useContext } from 'react';

export type BalanceRebuildCapability = {
  readonly rebuild: () => Promise<void>;
  readonly isPending: boolean;
  readonly error: Error | null;
};

export const BalanceRebuildContext = createContext<BalanceRebuildCapability | null>(null);

export function useBalanceRebuild(): BalanceRebuildCapability {
  const capability = useContext(BalanceRebuildContext);
  if (capability === null) throw new Error('Balance rebuild provider is missing');
  return capability;
}
