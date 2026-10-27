import { defineTableColumns } from '../../../renderer/lib/table-columns';

/** Column keys and header text of the inventory list; the table adds the holder-scope suffix. */
export const inventoryColumns = defineTableColumns('inventory.list', {
  name: 'Найменування',
  nomenclatureNumber: 'Номенклатурний номер',
  inventoryNumber: 'Інвентарний номер',
  book: 'Книга',
  source: 'Джерело',
  quantity: 'Кількість',
  unitPrice: 'Ціна за одиницю',
  value: 'Загальна вартість',
});
