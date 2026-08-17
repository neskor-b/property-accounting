import { Alert, Input, Select, Space } from 'antd';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../document-types';
import type { DocumentFilterValues } from '../model/useDocumentSearch';

// The filters are the list screen's route-backed state, owned by `useDocumentSearch`. This panel
// does not own them, so it reports a change upwards (docs/rules/renderer.md §2) instead of
// navigating itself.
type DocumentFiltersProps = {
  readonly filters: DocumentFilterValues;
  readonly onFilterChange: <Key extends keyof DocumentFilterValues>(key: Key, value: DocumentFilterValues[Key]) => void;
};

export function DocumentFilters({ filters, onFilterChange }: DocumentFiltersProps) {
  const documentTypes = useDocumentTypes();
  const statuses = useDocumentTypeStatuses(filters.documentTypeId);

  return (
    <Space orientation="vertical" size="small" className="document-filters">
      {documentTypes.isError ? (
        <Alert
          type="error"
          showIcon
          title={documentTypes.error?.message ?? 'Не вдалося завантажити типи документів'}
        />
      ) : null}
      <Space size="middle" wrap>
        <Select
          aria-label="Тип документа"
          allowClear
          placeholder="Тип документа"
          value={filters.documentTypeId}
          options={(documentTypes.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
          onChange={(value) => onFilterChange('documentTypeId', value ?? null)}
        />
        <Select
          aria-label="Статус"
          allowClear
          disabled={filters.documentTypeId === null}
          placeholder={filters.documentTypeId === null ? 'Спершу оберіть тип документа' : 'Статус'}
          value={filters.statusId}
          options={(statuses.data ?? []).map((status) => ({ value: status.statusId, label: status.statusName }))}
          onChange={(value) => onFilterChange('statusId', value ?? null)}
        />
        <Input
          aria-label="Журнал реєстрації"
          placeholder="Журнал реєстрації"
          value={filters.registerName}
          onChange={(event) => onFilterChange('registerName', event.target.value)}
        />
        <Input
          aria-label="Дата з"
          placeholder="РРРР-ММ-ДД"
          value={filters.dateFrom}
          onChange={(event) => onFilterChange('dateFrom', event.target.value)}
        />
        <Input
          aria-label="Дата до"
          placeholder="РРРР-ММ-ДД"
          value={filters.dateTo}
          onChange={(event) => onFilterChange('dateTo', event.target.value)}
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
          onChange={(value) => onFilterChange('completion', value ?? null)}
        />
      </Space>
    </Space>
  );
}
