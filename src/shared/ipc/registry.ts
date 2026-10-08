import type { LegacyAccountingApi } from '../contracts';
import type { ChannelRegistry, RegistryApi } from './channel';

/**
 * Every `AccountingApi` namespace described with `defineChannel`, keyed by namespace name.
 * Preload generates these namespaces; each feature migration adds its own here.
 */
export const accountingChannels = {} as const satisfies ChannelRegistry;

type GeneratedAccountingApi = RegistryApi<typeof accountingChannels>;

type NamespaceInBothParts = keyof LegacyAccountingApi & keyof GeneratedAccountingApi;

/**
 * The renderer's whole API: the legacy namespaces plus the generated ones. A namespace present in
 * both parts collapses the type to a marker naming it, so the build fails until one is removed.
 */
export type AccountingApi = [NamespaceInBothParts] extends [never]
  ? LegacyAccountingApi & GeneratedAccountingApi
  : { readonly namespaceInBothParts: NamespaceInBothParts };

declare global {
  interface Window {
    accountingApi: AccountingApi;
  }
}
