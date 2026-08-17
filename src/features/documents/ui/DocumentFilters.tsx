import { Alert, Input, Select, Space, DatePicker } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../document-types';
import type { DocumentFilterValues } from '../model/useDocumentSearch';

const filterDateFormat = 'YYYY-MM-DD';

function toDateValue(value: string): Dayjs | null {
  return value === '' ? null : dayjs(value, filterDateFormat);
}

function toFilterDate(value: Dayjs | null): string {
  return value === null ? '' : value.format(filterDateFormat);
}

// The filters are the list screen's route-backed state, owned by `useDocumentSearch`. This panel
// does not own them, so it reports a change upwards (docs/rules/renderer.md §2) instead of
// navigating itself.
type DocumentFiltersProps = {
  readonly filters: DocumentFilterValues;
  readonly onFilterChange: <Key extends keyof DocumentFilterValues>(
    key: Key,
    value: DocumentFilterValues[Key],
  ) => void;
  readonly onDateRangeChange: (dateFrom: string, dateTo: string) => void;
};

export function DocumentFilters({
  filters,
  onFilterChange,
  onDateRangeChange,
}: DocumentFiltersProps) {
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
        {filters.documentTypeId && (
          <Select
            aria-label="Статус"
            allowClear
            disabled={filters.documentTypeId === null}
            placeholder="Статус"
            value={filters.statusId}
            options={(statuses.data ?? []).map((status) => ({
              value: status.statusId,
              label: status.statusName,
            }))}
            onChange={(value) => onFilterChange('statusId', value ?? null)}
          />
        )}

        <Input
          aria-label="Журнал реєстрації"
          placeholder="Журнал реєстрації"
          value={filters.registerName}
          onChange={(event) => onFilterChange('registerName', event.target.value)}
        />
        <DatePicker.RangePicker
          placeholder={['Дата з', 'Дата до']}
          format={filterDateFormat}
          value={[toDateValue(filters.dateFrom), toDateValue(filters.dateTo)]}
          onChange={(dates) =>
            onDateRangeChange(toFilterDate(dates?.[0] ?? null), toFilterDate(dates?.[1] ?? null))
          }
        />
        <Select
          aria-label="Завершеність"
          allowClear
          placeholder="Завершеність"
          value={filters.completion}
          options={[
            { value: 'UNFINISHED', label: 'Не завершено' },
            { value: 'FINAL', label: 'Завершено' },
          ]}
          onChange={(value) => onFilterChange('completion', value ?? null)}
        />
      </Space>
    </Space>
  );
}
