import { App as AntdApp, Input, Select, Space, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { FilterDrawer, SearchSelect } from '../../../../renderer/lib/components';
import { DocumentTypeTabs } from '../DocumentTypeTabs/DocumentTypeTabs';
import { formatDocumentLabel, useDocumentOptionSource } from '../../../documents';
import { useReferenceOptions } from '../../../references';
import {
  serviceStateLabels,
  type InventoryFilterValues,
  type InventoryServiceStateFilter,
} from '../../model/inventory-list-filters';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';

const fieldWidth = { width: '100%' };

const stateOptions: Array<{ value: InventoryFilterValues['state']; label: string }> = [
  { value: 'ACTIVE', label: 'Активні' },
  { value: 'ARCHIVED', label: 'Архівні' },
  { value: 'ALL', label: 'Усі' },
];

const serviceStateOptions = (['STORED', 'IN_SERVICE', 'WITHDRAWN'] as const satisfies readonly InventoryServiceStateFilter[])
  .map((value) => ({ value, label: serviceStateLabels[value] }));

// The applied filters are the list screen's route-backed state, owned by `useInventorySearch`.
// This drawer does not own them: it edits a local draft and reports a finished draft upward via
// `onApply` (docs/rules/renderer.md §2, §6b) instead of navigating itself field by field.
type InventoryFilterDrawerProps = {
  readonly filters: InventoryFilterValues;
  readonly onApply: (next: InventoryFilterValues) => void;
};

export function InventoryFilterDrawer({ filters, onApply }: InventoryFilterDrawerProps) {
  const { notification } = AntdApp.useApp();
  const [draft, setDraft] = useState<InventoryFilterValues>(filters);
  const books = useReferenceOptions('ACCOUNTING_BOOK');
  const categories = useReferenceOptions('INVENTORY_CATEGORY');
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

  useEffect(() => {
    const failures = [
      {
        key: 'inventory-filter-books-error',
        error: books.error,
        message: 'Не вдалося завантажити книги обліку',
      },
      {
        key: 'inventory-filter-categories-error',
        error: categories.error,
        message: 'Не вдалося завантажити категорії майна',
      },
      {
        key: 'inventory-filter-locations-error',
        error: locations.error,
        message: 'Не вдалося завантажити місця зберігання',
      },
      {
        key: 'inventory-filter-persons-error',
        error: persons.error,
        message: 'Не вдалося завантажити відповідальних осіб',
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
  }, [books.error, categories.error, locations.error, notification, persons.error]);

  function handleOpen(): void {
    // The draft's whole reason for existing (docs/rules/renderer.md §6b): re-seed from the
    // currently-applied filters synchronously, before the drawer's content renders, instead of an
    // effect that would make this a second owner of the applied filters.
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
          value={draft.bookId}
          // Every book is selectable here, deactivated ones included: a book can be retired while
          // its inventory remains, and that inventory must stay findable. This is the filter's own,
          // deliberately different treatment from a form's select, which disables an inactive entry
          // instead.
          options={(books.data ?? []).map((book) => ({ value: book.id, label: book.name }))}
          onChange={(value) => setDraft({ ...draft, bookId: value ?? null, sheet: '' })}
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
          value={draft.categoryId}
          // Deactivated categories stay selectable for the same reason as the book field above.
          options={(categories.data ?? []).map((category) => ({ value: category.id, label: category.name }))}
          onChange={(value) => setDraft({ ...draft, categoryId: value ?? null })}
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
          options={(locations.data ?? []).map((location) => ({ value: location.id, label: location.name }))}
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
          value={draft.personId}
          // Deactivated responsible persons stay selectable for the same reason as the book field
          // above.
          options={(persons.data ?? []).map((person) => ({ value: person.id, label: person.name }))}
          onChange={(value) => setDraft({ ...draft, personId: value ?? null })}
        />
        <Select
          aria-label="Стан"
          style={fieldWidth}
          value={draft.state}
          // Three fixed options, never more: no reason to virtualize this list.
          virtual={false}
          // Unlike the id filters above, state always holds one of its three concrete values —
          // never cleared to an empty selection (decision 32): no `allowClear` here.
          options={stateOptions}
          onChange={(value) => setDraft({ ...draft, state: value })}
        />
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
        <SearchSelect
          id="inventory-filter-document"
          label="Документ"
          placeholder="Документ"
          source={documents}
          value={draft.documentId ?? ''}
          onChange={(value) => setDraft({ ...draft, documentId: value === '' ? null : value })}
          onBlur={() => undefined}
          disabled={false}
          // A type tab with no documents is not an empty catalog: the notice names the catalog.
          emptyNotice={documentTypeId === null
            ? <Typography.Text type="secondary">Немає документів, пов'язаних з майном</Typography.Text>
            : null}
          popupAction={null}
          popupHeader={<DocumentTypeTabs value={documentTypeId} onChange={setDocumentTypeId} />}
        />
      </Space>
    </FilterDrawer>
  );
}
