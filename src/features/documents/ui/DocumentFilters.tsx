import { Input, Select, Space } from 'antd';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../document-types';
import type { DocumentFilterValues } from '../model/useDocumentSearch';

type DocumentFiltersProps = {
  readonly filters: DocumentFilterValues;
  readonly setFilter: <Key extends keyof DocumentFilterValues>(key: Key, value: DocumentFilterValues[Key]) => void;
};

export function DocumentFilters({ filters, setFilter }: DocumentFiltersProps) {
  const documentTypes = useDocumentTypes();
  const statuses = useDocumentTypeStatuses(filters.documentTypeId);

  return (
    <Space size="middle" wrap>
      <Select
        aria-label="Тип документа"
        allowClear
        placeholder="Тип документа"
        value={filters.documentTypeId}
        options={(documentTypes.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
        onChange={(value) => setFilter('documentTypeId', value ?? null)}
      />
      <Select
        aria-label="Статус"
        allowClear
        disabled={filters.documentTypeId === null}
        placeholder={filters.documentTypeId === null ? 'Спершу оберіть тип документа' : 'Статус'}
        value={filters.statusId}
        options={(statuses.data ?? []).map((status) => ({ value: status.statusId, label: status.statusName }))}
        onChange={(value) => setFilter('statusId', value ?? null)}
      />
      <Input
        aria-label="Журнал реєстрації"
        placeholder="Журнал реєстрації"
        value={filters.registerName}
        onChange={(event) => setFilter('registerName', event.target.value)}
      />
      <Input
        aria-label="Дата з"
        placeholder="РРРР-ММ-ДД"
        value={filters.dateFrom}
        onChange={(event) => setFilter('dateFrom', event.target.value)}
      />
      <Input
        aria-label="Дата до"
        placeholder="РРРР-ММ-ДД"
        value={filters.dateTo}
        onChange={(event) => setFilter('dateTo', event.target.value)}
      />
      <Select
        aria-label="Завершеність"
        allowClear
        placeholder="Завершеність"
        value={filters.completion}
        options={[
          { value: 'UNFINISHED', label: 'Без завершального статусу' },
          { value: 'FINAL', label: 'У завершальному статусі' },
        ]}
        onChange={(value) => setFilter('completion', value ?? null)}
      />
    </Space>
  );
}
