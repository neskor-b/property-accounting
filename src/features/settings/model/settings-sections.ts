import type { ReferenceKind } from '../../../shared/references/contract';
import type { SettingsTab } from './settings-tab';

// The list of seven catalog tabs of this slice: tab → catalog kind shown by ReferenceSection.
// The type constructors (operation-types, document-types) are assembled in SettingsPage.
export const settingsReferenceSections: readonly { tab: SettingsTab; kind: ReferenceKind }[] = [
  { tab: 'locations', kind: 'LOCATION' },
  { tab: 'persons', kind: 'RESPONSIBLE_PERSON' },
  { tab: 'statuses', kind: 'STATUS' },
  { tab: 'books', kind: 'ACCOUNTING_BOOK' },
  { tab: 'categories', kind: 'INVENTORY_CATEGORY' },
  { tab: 'sources', kind: 'INVENTORY_SOURCE' },
  { tab: 'registers', kind: 'DOCUMENT_REGISTER' },
];
