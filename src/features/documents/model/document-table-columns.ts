import { defineTableColumns } from '../../../renderer/lib/table-columns';

export const documentColumns = defineTableColumns('documents.list', {
  number: 'Номер',
  type: 'Тип',
  date: 'Дата документа',
  status: 'Статус',
  tags: 'Позначки',
  register: 'Журнал',
  signed: 'Підписано',
});
