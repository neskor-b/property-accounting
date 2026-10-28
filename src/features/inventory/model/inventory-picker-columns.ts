import { defineTableColumns } from '../../../renderer/lib/table-columns';

/**
 * Column keys and header text of the «Додати майно» picker. Its own table id, so the columns hidden
 * here are remembered apart from the inventory list's.
 */
export const inventoryPickerColumns = defineTableColumns('inventory.picker', {
  name: 'Назва',
  nomenclatureNumber: 'Номенклатурний номер',
  inventoryNumber: 'Інвентарний номер',
  unit: 'Од. виміру',
  book: 'Книга',
  category: 'Категорія',
  quantity: 'Кількість',
});
