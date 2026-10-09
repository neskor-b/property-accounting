import type { LegacyAccountingApi } from '../shared/contracts';
import type { ChannelName, ChannelRegistry, RegistryApi } from '../shared/ipc/channel';
import { ipcChannels, type IpcChannel } from '../shared/ipc/channels';
import { accountingChannels, type AccountingApi } from '../shared/ipc/registry';

/** Sends one request over an accounting channel and resolves with main's public `Result`. */
export type InvokeIpc = (channel: ChannelName, request?: unknown) => Promise<unknown>;

function createLegacyAccountingApi(invoke: InvokeIpc): LegacyAccountingApi {
  const call = <Value>(channel: IpcChannel, request?: unknown): Promise<Value> =>
    invoke(channel, request) as Promise<Value>;

  const data: LegacyAccountingApi['data'] = Object.freeze({
    rebuildBalances: (): ReturnType<LegacyAccountingApi['data']['rebuildBalances']> =>
      call(ipcChannels.dataRebuildBalances),
    getLocation: (): ReturnType<LegacyAccountingApi['data']['getLocation']> =>
      call(ipcChannels.dataGetLocation),
    revealDatabase: (): ReturnType<LegacyAccountingApi['data']['revealDatabase']> =>
      call(ipcChannels.dataRevealDatabase),
    createBackup: (): ReturnType<LegacyAccountingApi['data']['createBackup']> =>
      call(ipcChannels.dataCreateBackup),
    checkIntegrity: (): ReturnType<LegacyAccountingApi['data']['checkIntegrity']> =>
      call(ipcChannels.dataCheckIntegrity),
    restoreBackup: (): ReturnType<LegacyAccountingApi['data']['restoreBackup']> =>
      call(ipcChannels.dataRestoreBackup),
    createDatabase: (createBackup): ReturnType<LegacyAccountingApi['data']['createDatabase']> =>
      call(ipcChannels.dataCreateDatabase, { createBackup }),
    relaunch: (): ReturnType<LegacyAccountingApi['data']['relaunch']> =>
      call(ipcChannels.dataRelaunch),
  });
  const home: LegacyAccountingApi['home'] = Object.freeze({
    getDashboard: () =>
      call<
        ReturnType<LegacyAccountingApi['home']['getDashboard']> extends Promise<infer Value>
          ? Value
          : never
      >(ipcChannels.homeGetDashboard),
  });

  return Object.freeze({
    data,
    home,
  });
}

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

/**
 * Builds the frozen renderer API: the legacy namespaces plus one generated namespace per entry of
 * `accountingChannels`. Tests pass their own registry as `channels`.
 */
export function createAccountingApi(invoke: InvokeIpc): AccountingApi;
export function createAccountingApi<Registry extends ChannelRegistry>(
  invoke: InvokeIpc,
  channels: Registry,
): LegacyAccountingApi & RegistryApi<Registry>;
export function createAccountingApi(
  invoke: InvokeIpc,
  channels: ChannelRegistry = accountingChannels,
): LegacyAccountingApi {
  return Object.freeze({
    ...createLegacyAccountingApi(invoke),
    ...generateNamespaces(invoke, channels),
  });
}
