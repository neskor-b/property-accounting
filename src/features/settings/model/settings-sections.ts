import type { ReferenceKind } from '../../../shared/schemas';
import type { SettingsTab } from './settings-tab';

// Перелік вкладок цього зрізу (9a): tab → вид довідника, який показує ReferenceSection. Задача 9b
// допише два розділи іншого роду (типи операцій, типи документів) перед цими пʼятьма.
export const settingsReferenceSections: readonly { tab: SettingsTab; kind: ReferenceKind }[] = [
  { tab: 'locations', kind: 'LOCATION' },
  { tab: 'persons', kind: 'RESPONSIBLE_PERSON' },
  { tab: 'statuses', kind: 'STATUS' },
  { tab: 'books', kind: 'ACCOUNTING_BOOK' },
  { tab: 'registers', kind: 'DOCUMENT_REGISTER' },
];
