import { homeChannels } from '../home/contract';
import { dataQualityChannels } from '../data-quality/contract';
import { dataChannels } from '../data/contract';
import { dataMergeChannels } from '../data-merge/contract';
import { inventoryChannels } from '../inventory/contract';
import { labelsChannels } from '../labels/contract';
import { excelImportChannels } from '../excel-import/contract';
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
  dataMerge: dataMergeChannels,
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
  dataQuality: dataQualityChannels,
  labels: labelsChannels,
  excelImport: excelImportChannels,
} as const satisfies ChannelRegistry;

/** Every channel name in `accountingChannels`, for code that must touch each registered channel. */
export function accountingChannelNames(): readonly ChannelName[] {
  return Object.values(accountingChannels).flatMap((channels: NamespaceChannels) =>
    Object.values(channels).map((channel) => channel.name),
  );
}

/** The complete renderer API, derived solely from the accounting channel registry. */
export type AccountingApi = RegistryApi<typeof accountingChannels>;

declare global {
  interface Window {
    accountingApi: AccountingApi;
  }
}
