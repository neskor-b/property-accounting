import { homeChannels } from '../home/contract';
import { dataChannels } from '../data/contract';
import type { LegacyAccountingApi } from '../contracts';
import { inventoryChannels } from '../inventory/contract';
import {
  documentTemplatesChannels,
  generatedDocumentsChannels,
} from '../document-templates/contract';
import { documentsChannels } from '../documents/contract';
import { documentTypesChannels } from '../document-types/contract';
import { operationsChannels } from '../operations/contract';
import { operationTypesChannels } from '../operation-types/contract';
import { locationsChannels } from '../locations/contract';
import { referencesChannels } from '../references/contract';
import { responsiblePeopleChannels } from '../responsible-people/contract';
import type { ChannelName, ChannelRegistry, NamespaceChannels, RegistryApi } from './channel';

/**
 * Every `AccountingApi` namespace described with `defineChannel`, keyed by namespace name.
 * Preload generates these namespaces; each feature migration adds its own here.
 */
export const accountingChannels = {
  home: homeChannels,
  data: dataChannels,
  documentTemplates: documentTemplatesChannels,
  documents: documentsChannels,
  generatedDocuments: generatedDocumentsChannels,
  inventory: inventoryChannels,
  documentTypes: documentTypesChannels,
  locations: locationsChannels,
  operations: operationsChannels,
  operationTypes: operationTypesChannels,
  responsiblePeople: responsiblePeopleChannels,
  references: referencesChannels,
} as const satisfies ChannelRegistry;

/** Every channel name in `accountingChannels`, for code that must touch each registered channel. */
export function accountingChannelNames(): readonly ChannelName[] {
  return Object.values(accountingChannels).flatMap((channels: NamespaceChannels) =>
    Object.values(channels).map((channel) => channel.name),
  );
}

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
