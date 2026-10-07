import { DatePicker, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { FilterDrawer } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
import type { OperationFilterValues } from '../../model/operation-list-filters';
import { useQueryFailureNotice } from '../../../../renderer/lib/notifications';

const filterDateFormat = 'YYYY-MM-DD';
const fieldWidth = { width: '100%' };

function toDateValue(value: string): Dayjs | null {
  return value === '' ? null : dayjs(value, filterDateFormat);
}

function toFilterDate(value: Dayjs | null): string {
  return value === null ? '' : value.format(filterDateFormat);
}

// Edits a local draft of the journal's applied filters and reports the finished draft via `onApply`.
type OperationFilterDrawerProps = {
  readonly filters: OperationFilterValues;
  readonly onApply: (next: OperationFilterValues) => void;
};

export function OperationFilterDrawer({ filters, onApply }: OperationFilterDrawerProps) {
  const [draft, setDraft] = useState<OperationFilterValues>(filters);
  // `true`: a deactivated operation type stops being offered by the creation wizard (§8.2.1), but
  // its past operations must stay findable, so the filter — unlike the wizard — includes it.
  const operationTypes = useOperationTypes(true);

  useQueryFailureNotice(operationTypes.error, {
    key: 'operation-filter-types-error',
    message: 'Не вдалося завантажити типи операцій',
  });

  function handleOpen(): void {
    setDraft(filters);
  }

  function handleApply(): void {
    onApply(draft);
  }

  function handleCancel(): void {
    // Nothing to clean up here: the draft is plain component state, and handleOpen overwrites it
    // from `filters` the next time the drawer opens, so an abandoned draft is simply discarded.
  }

  return (
    <FilterDrawer title="Фільтри" onOpen={handleOpen} onApply={handleApply} onCancel={handleCancel}>
      <Space orientation="vertical" size="middle" style={fieldWidth}>
        {/* Operation types are already loaded in full, so the search narrows loaded options
            locally rather than issuing a request. «Стан» below is a fixed pair and keeps
            none. */}
        <Select
          aria-label="Тип операції"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Тип операції"
          style={fieldWidth}
          loading={operationTypes.isLoading}
          disabled={operationTypes.isError}
          // A deactivated type is selectable here too: it stops being offered by the creation
          // wizard (§8.2.1), but its past operations must stay findable. Same deliberate
          // difference from a form's select as the document and inventory filter drawers.
          options={(operationTypes.data ?? []).map((type) => ({
            value: type.id,
            label: type.isActive ? type.name : `${type.name} (архівний)`,
          }))}
          value={draft.operationTypeId}
          onChange={(value) => setDraft({ ...draft, operationTypeId: value ?? null })}
        />
        <Select
          aria-label="Стан"
          allowClear
          placeholder="Стан: усі"
          style={fieldWidth}
          value={draft.state}
          options={[
            { value: 'DRAFT', label: 'Чернетки' },
            { value: 'POSTED', label: 'Проведені' },
          ]}
          onChange={(value) => setDraft({ ...draft, state: value ?? null })}
        />
        <DatePicker.RangePicker
          style={fieldWidth}
          placeholder={['Дата з', 'Дата до']}
          format={filterDateFormat}
          value={[toDateValue(draft.dateFrom), toDateValue(draft.dateTo)]}
          onChange={(dates) =>
            setDraft({
              ...draft,
              dateFrom: toFilterDate(dates?.[0] ?? null),
              dateTo: toFilterDate(dates?.[1] ?? null),
            })
          }
        />
      </Space>
    </FilterDrawer>
  );
}
