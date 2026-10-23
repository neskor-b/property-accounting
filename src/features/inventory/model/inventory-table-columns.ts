import type { ColumnChoice } from '../../../renderer/lib/components';

/** Identifies the inventory list for the remembered choice of visible columns. */
export const inventoryTableId = 'inventory.list';

/** Column header text, one per column key; the table adds the holder-scope suffix itself. */
export const inventoryColumnLabels = {
  name: 'Найменування',
  inventoryNumber: 'Інвентарний номер',
  book: 'Книга',
  source: 'Джерело',
  quantity: 'Кількість',
  unitPrice: 'Ціна за одиницю',
  value: 'Загальна вартість',
} as const;

export const inventoryColumnChoices: readonly ColumnChoice[] = Object.entries(
  inventoryColumnLabels,
).map(([key, label]) => ({ key, label }));
