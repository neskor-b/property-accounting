import { defineTableColumns } from '../../../renderer/lib/table-columns';

export const operationColumns = defineTableColumns('operations.journal', {
  date: 'Дата',
  type: 'Тип операції',
  state: 'Стан',
  tags: 'Позначки',
  document: 'Документи-підстави',
  movement: 'Рух / зміна стану',
  lineCount: 'Позиції',
});
