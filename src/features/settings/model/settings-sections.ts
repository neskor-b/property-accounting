import type { ReferenceKind } from '../../../shared/schemas';
import type { SettingsTab } from './settings-tab';

// Перелік шести довідникових вкладок цього зрізу: tab → вид довідника, який показує ReferenceSection.
// Конструктори типів (operation-types, document-types) збираються в SettingsPage.
export const settingsReferenceSections: readonly { tab: SettingsTab; kind: ReferenceKind }[] = [
  { tab: 'locations', kind: 'LOCATION' },
  { tab: 'persons', kind: 'RESPONSIBLE_PERSON' },
  { tab: 'statuses', kind: 'STATUS' },
  { tab: 'books', kind: 'ACCOUNTING_BOOK' },
  { tab: 'categories', kind: 'INVENTORY_CATEGORY' },
  { tab: 'registers', kind: 'DOCUMENT_REGISTER' },
];
