import { App as AntdApp, DatePicker, Select, Space } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { FilterDrawer } from '../../../../renderer/lib/components';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../../document-types';
import { useReferenceOptions } from '../../../references';
import type { DocumentFilterValues } from '../../model/useDocumentSearch';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';

const filterDateFormat = 'YYYY-MM-DD';
const fieldWidth = { width: '100%' };

function toDateValue(value: string): Dayjs | null {
  return value === '' ? null : dayjs(value, filterDateFormat);
}

function toFilterDate(value: Dayjs | null): string {
  return value === null ? '' : value.format(filterDateFormat);
}

// The applied filters are the list screen's route-backed state, owned by `useDocumentSearch`.
// This drawer does not own them: it edits a local draft and reports a finished draft upward via
// `onApply` (docs/rules/renderer.md §2, §6b) instead of navigating itself field by field.
type DocumentFilterDrawerProps = {
  readonly filters: DocumentFilterValues;
  readonly onApply: (next: DocumentFilterValues) => void;
};

export function DocumentFilterDrawer({ filters, onApply }: DocumentFilterDrawerProps) {
  const { notification } = AntdApp.useApp();
  const [draft, setDraft] = useState<DocumentFilterValues>(filters);
  const documentTypes = useDocumentTypes(true);
  const statuses = useDocumentTypeStatuses(draft.documentTypeId);
  const registers = useReferenceOptions('DOCUMENT_REGISTER');

  useEffect(() => {
    const failures = [
      {
        key: 'document-filter-types-error',
        error: documentTypes.error,
        message: 'Не вдалося завантажити типи документів',
      },
      {
        key: 'document-filter-statuses-error',
        error: statuses.error,
        message: 'Не вдалося завантажити статуси документів',
      },
      {
        key: 'document-filter-registers-error',
        error: registers.error,
        message: 'Не вдалося завантажити журнали реєстрації',
      },
    ];
    for (const failure of failures) {
      if (failure.error) {
        notification.error({
          key: failure.key,
          ...failureNotification(failure.error, failure.message),
        });
      }
    }
  }, [documentTypes.error, notification, registers.error, statuses.error]);

  function handleOpen(): void {
    // The draft's whole reason for existing (docs/rules/renderer.md §6b): re-seed from the
    // currently-applied filters synchronously, before the drawer's content renders, instead of an
    // effect that would make this a second owner of the applied filters.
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
        {/* Types, statuses and registers are already loaded in full (the chips resolve id → name
            from those same lists), so the search narrows already-loaded options locally rather
            than issuing a request. «Завершеність» below is a fixed pair and keeps none. */}
        <Select
          aria-label="Тип документа"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Тип документа"
          style={fieldWidth}
          loading={documentTypes.isLoading}
          disabled={documentTypes.isError}
          value={draft.documentTypeId}
          options={(documentTypes.data ?? []).map((type) => ({ value: type.id, label: type.name }))}
          onChange={(value) =>
            setDraft({ ...draft, documentTypeId: value ?? null, statusId: null })
          }
        />
        {draft.documentTypeId && (
          <Select
            aria-label="Статус"
            showSearch={{ optionFilterProp: 'label' }}
            allowClear
            placeholder="Статус"
            style={fieldWidth}
            loading={statuses.isLoading}
            disabled={statuses.isError}
            value={draft.statusId}
            options={(statuses.data ?? []).map((status) => ({
              value: status.statusId,
              label: status.statusName,
            }))}
            onChange={(value) => setDraft({ ...draft, statusId: value ?? null })}
          />
        )}
        <Select
          aria-label="Журнал реєстрації"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Журнал реєстрації"
          style={fieldWidth}
          loading={registers.isLoading}
          disabled={registers.isError}
          value={draft.registerId}
          // Every register is selectable here, deactivated ones included: a register can be
          // retired while its documents remain, and those documents must stay findable. This is
          // the filter's own, deliberately different treatment from the form's select, which
          // disables an inactive register instead.
          options={(registers.data ?? []).map((register) => ({
            value: register.id,
            label: register.name,
          }))}
          onChange={(value) => setDraft({ ...draft, registerId: value ?? null })}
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
        <Select
          aria-label="Завершеність"
          allowClear
          placeholder="Завершеність"
          style={fieldWidth}
          value={draft.completion}
          options={[
            { value: 'UNFINISHED', label: 'Не завершено' },
            { value: 'FINAL', label: 'Завершено' },
          ]}
          onChange={(value) => setDraft({ ...draft, completion: value ?? null })}
        />
      </Space>
    </FilterDrawer>
  );
}
