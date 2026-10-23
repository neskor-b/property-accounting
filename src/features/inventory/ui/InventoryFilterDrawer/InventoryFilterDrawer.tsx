import { Checkbox, Input, Select, Space, Typography } from 'antd';
import { useState } from 'react';
import { FilterDrawer, SearchSelect } from '../../../../renderer/lib/components';
import { DocumentTypeTabs } from '../DocumentTypeTabs/DocumentTypeTabs';
import { formatDocumentLabel, useDocumentOptionSource } from '../../../documents';
import { useReferenceOptions } from '../../../references';
import {
  serviceStateLabels,
  type InventoryFilterValues,
  type InventoryServiceStateFilter,
} from '../../model/inventory-list-filters';
import { useQueryFailureNotice } from '../../../../renderer/lib/notifications';

const fieldWidth = { width: '100%' };

const stateOptions: Array<{ value: InventoryFilterValues['state']; label: string }> = [
  { value: 'ACTIVE', label: 'Активні' },
  { value: 'ARCHIVED', label: 'Архівні' },
  { value: 'ALL', label: 'Усі' },
];

const serviceStateOptions = (
  ['STORED', 'PARTIAL', 'IN_SERVICE'] as const satisfies readonly InventoryServiceStateFilter[]
).map((value) => ({ value, label: serviceStateLabels[value] }));

// Edits a local draft of the list's applied filters and reports the finished draft via `onApply`.
type InventoryFilterDrawerProps = {
  readonly filters: InventoryFilterValues;
  readonly onApply: (next: InventoryFilterValues) => void;
  /** A statement over a period has no single service state, so its screen turns the field off. */
  readonly withServiceState?: boolean;
};

export function InventoryFilterDrawer({
  filters,
  onApply,
  withServiceState = true,
}: InventoryFilterDrawerProps) {
  const [draft, setDraft] = useState<InventoryFilterValues>(filters);
  const books = useReferenceOptions('ACCOUNTING_BOOK');
  const categories = useReferenceOptions('INVENTORY_CATEGORY');
  const sources = useReferenceOptions('INVENTORY_SOURCE');
  const locations = useReferenceOptions('LOCATION');
  const persons = useReferenceOptions('RESPONSIBLE_PERSON');
  // Ephemeral, like the draft: it only narrows the document field's own options and is never
  // applied to the route.
  const [documentTypeId, setDocumentTypeId] = useState<string | null>(null);
  const documents = useDocumentOptionSource({
    selectedValue: draft.documentId ?? '',
    documentTypeIds: documentTypeId === null ? undefined : [documentTypeId],
    toOption: (document) => ({ value: document.id, label: formatDocumentLabel(document) }),
    linkedToInventory: true,
  });

  useQueryFailureNotice(books.error, {
    key: 'inventory-filter-books-error',
    message: 'Не вдалося завантажити книги обліку',
  });
  useQueryFailureNotice(categories.error, {
    key: 'inventory-filter-categories-error',
    message: 'Не вдалося завантажити категорії майна',
  });
  useQueryFailureNotice(sources.error, {
    key: 'inventory-filter-sources-error',
    message: 'Не вдалося завантажити джерела надходження',
  });
  useQueryFailureNotice(locations.error, {
    key: 'inventory-filter-locations-error',
    message: 'Не вдалося завантажити місця зберігання',
  });
  useQueryFailureNotice(persons.error, {
    key: 'inventory-filter-persons-error',
    message: 'Не вдалося завантажити відповідальних осіб',
  });

  function handleOpen(): void {
    setDraft(filters);
    setDocumentTypeId(null);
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
        {/* The catalogs behind these four fields arrive in full — `references.list` has no
            server-side search, and InventoryFilterChips resolves id → name from that same full
            list — so narrowing a field is a local filter over already-loaded options, not a
            request. «Стан» below keeps none: three fixed options need no search. */}
        <Select
          aria-label="Книга обліку"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Книга обліку"
          style={fieldWidth}
          loading={books.isLoading}
          disabled={books.isError}
          value={draft.bookId === null ? 'MISSING' : draft.bookId}
          // Every book is selectable here, deactivated ones included: a book can be retired while
          // its inventory remains, and that inventory must stay findable. This is the filter's own,
          // deliberately different treatment from a form's select, which disables an inactive entry
          // instead.
          options={[
            ...(withServiceState ? [{ value: 'MISSING', label: 'Не зазначено' }] : []),
            ...(books.data ?? []).map((book) => ({ value: book.id, label: book.name })),
          ]}
          onChange={(value) =>
            setDraft({ ...draft, bookId: value === 'MISSING' ? null : value, sheet: '' })
          }
        />
        {draft.bookId && (
          <Input
            aria-label="Аркуш"
            placeholder="Аркуш"
            style={fieldWidth}
            value={draft.sheet}
            onChange={(event) => setDraft({ ...draft, sheet: event.target.value })}
          />
        )}
        <Select
          aria-label="Категорія"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Категорія"
          style={fieldWidth}
          loading={categories.isLoading}
          disabled={categories.isError}
          value={draft.categoryId === null ? 'MISSING' : draft.categoryId}
          // Deactivated categories stay selectable for the same reason as the book field above.
          options={[
            ...(withServiceState ? [{ value: 'MISSING', label: 'Не зазначено' }] : []),
            ...(categories.data ?? []).map((category) => ({
              value: category.id,
              label: category.name,
            })),
          ]}
          onChange={(value) =>
            setDraft({ ...draft, categoryId: value === 'MISSING' ? null : value })
          }
        />
        <Select
          aria-label="Джерело"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Джерело"
          style={fieldWidth}
          loading={sources.isLoading}
          disabled={sources.isError}
          value={draft.sourceId === null ? 'MISSING' : draft.sourceId}
          // Deactivated sources stay selectable for the same reason as the book field above.
          options={[
            ...(withServiceState ? [{ value: 'MISSING', label: 'Не зазначено' }] : []),
            ...(sources.data ?? []).map((source) => ({
              value: source.id,
              label: source.name,
            })),
          ]}
          onChange={(value) => setDraft({ ...draft, sourceId: value === 'MISSING' ? null : value })}
        />
        <Select
          aria-label="Місце зберігання"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Місце зберігання"
          style={fieldWidth}
          loading={locations.isLoading}
          disabled={locations.isError}
          value={draft.locationId}
          // Deactivated locations stay selectable for the same reason as the book field above.
          options={(locations.data ?? []).map((location) => ({
            value: location.id,
            label: location.name,
          }))}
          onChange={(value) => setDraft({ ...draft, locationId: value ?? null })}
        />
        <Select
          aria-label="Відповідальна особа"
          showSearch={{ optionFilterProp: 'label' }}
          allowClear
          placeholder="Відповідальна особа"
          style={fieldWidth}
          loading={persons.isLoading}
          disabled={persons.isError}
          value={draft.personId === null ? 'MISSING' : draft.personId}
          // Deactivated responsible persons stay selectable for the same reason as the book field
          // above.
          options={[
            ...(withServiceState ? [{ value: 'MISSING', label: 'Не закріплено' }] : []),
            ...(persons.data ?? []).map((person) => ({ value: person.id, label: person.name })),
          ]}
          onChange={(value) => setDraft({ ...draft, personId: value === 'MISSING' ? null : value })}
        />
        <Select
          aria-label="Стан"
          style={fieldWidth}
          value={draft.state}
          // Three fixed options, never more: no reason to virtualize this list.
          virtual={false}
          // State always holds one of its three values, so it cannot be cleared.
          options={stateOptions}
          onChange={(value) => setDraft({ ...draft, state: value })}
        />
        {withServiceState && (
          <Select
            aria-label="Експлуатація"
            allowClear
            placeholder="Експлуатація"
            style={fieldWidth}
            value={draft.serviceState}
            virtual={false}
            options={serviceStateOptions}
            onChange={(value) => setDraft({ ...draft, serviceState: value ?? null })}
          />
        )}
        {withServiceState && (
          <>
            <Checkbox
              checked={draft.positiveBalanceOnly === true}
              onChange={(event) =>
                setDraft({ ...draft, positiveBalanceOnly: event.target.checked ? true : undefined })
              }
            >
              Лише позитивний залишок
            </Checkbox>
            <Select
              aria-label="Стан частки залишку"
              placeholder="Стан частки залишку"
              allowClear
              style={fieldWidth}
              value={draft.balanceServiceState}
              options={['STORED', 'IN_SERVICE'].map((value) => ({
                value,
                label: serviceStateLabels[value as 'STORED' | 'IN_SERVICE'],
              }))}
              onChange={(value) => setDraft({ ...draft, balanceServiceState: value })}
            />
          </>
        )}
        <SearchSelect
          id="inventory-filter-document"
          label="Документ"
          placeholder="Документ"
          source={documents}
          value={draft.documentId ?? ''}
          onChange={(value) => setDraft({ ...draft, documentId: value === '' ? null : value })}
          onBlur={() => undefined}
          // A type tab with no documents is not an empty catalog: the notice names the catalog.
          emptyNotice={
            documentTypeId === null ? (
              <Typography.Text type="secondary">
                Немає документів, пов'язаних з майном
              </Typography.Text>
            ) : null
          }
          popupAction={null}
          popupHeader={<DocumentTypeTabs value={documentTypeId} onChange={setDocumentTypeId} />}
        />
      </Space>
    </FilterDrawer>
  );
}
