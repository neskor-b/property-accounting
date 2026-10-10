import type { ChannelName, ChannelRegistry, RegistryApi } from '../shared/ipc/channel';

import { accountingChannels, type AccountingApi } from '../shared/ipc/registry';

/** Sends one request over an accounting channel and resolves with main's public `Result`. */
export type InvokeIpc = (channel: ChannelName, request?: unknown) => Promise<unknown>;

function generateNamespaces<Registry extends ChannelRegistry>(
  invoke: InvokeIpc,
  channels: Registry,
): RegistryApi<Registry> {
  const namespaces = Object.entries(channels).map(([namespace, definitions]) => [
    namespace,
    Object.freeze(
      Object.fromEntries(
        Object.entries(definitions).map(([method, definition]) => [
          method,
          (request?: unknown) => invoke(definition.name, request),
        ]),
      ),
    ),
  ]);
  // Object.entries loses the per-key method types the registry carries; main validates every response shape it sends.
  return Object.fromEntries(namespaces) as RegistryApi<Registry>;
}

/** Builds a frozen namespace for each described channel group; custom registries support focused tests. */
export function createAccountingApi(invoke: InvokeIpc): AccountingApi;
export function createAccountingApi<Registry extends ChannelRegistry>(
  invoke: InvokeIpc,
  channels: Registry,
): RegistryApi<Registry>;
export function createAccountingApi(
  invoke: InvokeIpc,
  channels: ChannelRegistry = accountingChannels,
): RegistryApi<ChannelRegistry> {
  return Object.freeze(generateNamespaces(invoke, channels));
}
