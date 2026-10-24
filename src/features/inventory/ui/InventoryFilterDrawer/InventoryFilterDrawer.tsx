import { Checkbox, Input, Select, Space, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { FilterDrawer, SearchSelect } from '../../../../renderer/lib/components';
import { useQueryFailureNotice } from '../../../../renderer/lib/notifications';
import type { InventoryFilterDimension } from '../../../../shared/inventory/contract';
import { formatDocumentLabel, useDocumentOptionSource } from '../../../documents';
import { useReferenceOptions } from '../../../references';
import type { InventoryFilterSelection } from '../../model/inventory-filter-selection';
import {
  groupFilterOptions,
  type FilterSelectOptions,
  type InventoryFilterSelectOption,
} from '../../model/inventory-filter-option-groups';
import {
  serviceStateLabels,
  type InventoryFilterValues,
  type InventoryServiceStateFilter,
} from '../../model/inventory-list-filters';
import { useInventoryFilterOptions } from '../../model/useInventoryFilterOptions';
import { DocumentTypeTabs } from '../DocumentTypeTabs/DocumentTypeTabs';

const fieldWidth = { width: '100%' };

const stateOptions: Array<{ value: InventoryFilterValues['state']; label: string }> = [
  { value: 'ACTIVE', label: 'Активні' },
  { value: 'ARCHIVED', label: 'Архівні' },
  { value: 'ALL', label: 'Усі' },
];

const serviceStateOptions = (
  ['STORED', 'PARTIAL', 'IN_SERVICE'] as const satisfies readonly InventoryServiceStateFilter[]
).map((value) => ({ value, label: serviceStateLabels[value] }));

/** The shape Ant Design's `Select` actually renders: `label` becomes a muted node instead of plain
 * text, so `searchText` carries the plain name `showSearch`'s `optionFilterProp` filters on. */
type AntdFilterOption = { value: string; label: ReactNode; searchText: string };
type AntdFilterOptions = (AntdFilterOption | { label: string; options: AntdFilterOption[] })[];

function toAntdOption(option: InventoryFilterSelectOption): AntdFilterOption {
  return {
    value: option.value,
    label: option.muted ? (
      <Typography.Text type="secondary">{option.label}</Typography.Text>
    ) : (
      option.label
    ),
    searchText: option.searchText,
  };
}

function toAntdOptions(options: FilterSelectOptions): AntdFilterOptions {
  return options.map((entry) =>
    'options' in entry
      ? { label: entry.label, options: entry.options.map(toAntdOption) }
      : toAntdOption(entry),
  );
}

type DimensionField = 'bookId' | 'categoryId' | 'sourceId' | 'locationId' | 'personId';

/** One reference-backed field's draft key, catalog query and missing-reference behavior — the one
 * place the dimension → field/catalog/label mapping is written, shared by every field's options,
 * displayed value and (book aside) change handler. `missingLabel === null` means this field has no
 * `'MISSING'` sentinel value; `clearedValue` independently preserves the route model's unset value. */
type DimensionConfig = {
  readonly field: DimensionField;
  readonly ariaLabel: string;
  readonly reference: ReturnType<typeof useReferenceOptions>;
  readonly missingLabel: string | null;
  readonly clearedValue: null | undefined;
};

function selectedValue(config: DimensionConfig, draft: InventoryFilterValues): string | undefined {
  const raw = draft[config.field] as string | null | undefined;
  if (config.missingLabel === null) return raw ?? undefined;
  return raw === null ? 'MISSING' : raw;
}

function withDimensionValue(input: {
  readonly draft: InventoryFilterValues;
  readonly config: DimensionConfig;
  readonly value: string | undefined;
}): InventoryFilterValues {
  const { draft, config, value } = input;
  const next =
    value === undefined
      ? config.clearedValue
      : value === 'MISSING'
        ? config.missingLabel === null
          ? config.clearedValue
          : null
        : value;
  // `config.field` is only known at runtime, so TypeScript cannot check it against the specific
  // field's own type; `selectedValue` and the branch above are what keep `next` valid for it.
  return { ...draft, [config.field]: next } as InventoryFilterValues;
}

// Edits a local draft of the list's applied filters and reports the finished draft via `onApply`.
type InventoryFilterDrawerProps = {
  readonly filters: InventoryFilterValues;
  readonly onApply: (next: InventoryFilterValues) => void;
  /** What the panel narrows besides its own draft: the screen's search text and balances. */
  readonly selection: InventoryFilterSelection;
};

export function InventoryFilterDrawer({ filters, onApply, selection }: InventoryFilterDrawerProps) {
  const [draft, setDraft] = useState<InventoryFilterValues>(filters);
  const [isOpen, setIsOpen] = useState(false);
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

  // A statement over a period has no single service state, so its screen turns both the
  // missing-reference option and the service-state fields off — one decision, one place.
  const showsServiceState = selection.context.kind !== 'TURNOVER';

  const dimensionConfigs: Record<InventoryFilterDimension, DimensionConfig> = {
    BOOK: {
      field: 'bookId',
      ariaLabel: 'Книга обліку',
      reference: books,
      missingLabel: showsServiceState ? 'Не зазначено' : null,
      clearedValue: undefined,
    },
    CATEGORY: {
      field: 'categoryId',
      ariaLabel: 'Категорія',
      reference: categories,
      missingLabel: showsServiceState ? 'Не зазначено' : null,
      clearedValue: undefined,
    },
    SOURCE: {
      field: 'sourceId',
      ariaLabel: 'Джерело',
      reference: sources,
      missingLabel: showsServiceState ? 'Не зазначено' : null,
      clearedValue: undefined,
    },
    LOCATION: {
      field: 'locationId',
      ariaLabel: 'Місце зберігання',
      reference: locations,
      missingLabel: null,
      clearedValue: null,
    },
    PERSON: {
      field: 'personId',
      ariaLabel: 'Відповідальна особа',
      reference: persons,
      missingLabel: showsServiceState ? 'Не закріплено' : null,
      clearedValue: undefined,
    },
  };

  const { counts, error: filterOptionsError } = useInventoryFilterOptions({
    selection,
    draft,
    isOpen,
  });

  function optionsFor(dimension: InventoryFilterDimension): AntdFilterOptions {
    const config = dimensionConfigs[dimension];
    return toAntdOptions(
      groupFilterOptions({
        references: config.reference.data ?? [],
        counts: counts?.[dimension],
        missingLabel: config.missingLabel,
      }),
    );
  }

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
  useQueryFailureNotice(filterOptionsError instanceof Error ? filterOptionsError : null, {
    key: 'inventory-filter-options-error',
    message: 'Не вдалося порахувати варіанти фільтрів',
  });

  function handleOpen(): void {
    setDraft(filters);
    setDocumentTypeId(null);
    setIsOpen(true);
  }

  function handleApply(): void {
    onApply(draft);
    setIsOpen(false);
  }

  function handleCancel(): void {
    // Nothing to clean up here: the draft is plain component state, and handleOpen overwrites it
    // from `filters` the next time the drawer opens, so an abandoned draft is simply discarded.
    setIsOpen(false);
  }

  return (
    <FilterDrawer title="Фільтри" onOpen={handleOpen} onApply={handleApply} onCancel={handleCancel}>
      <Space orientation="vertical" size="middle" style={fieldWidth}>
        {/* The catalogs behind these five fields arrive in full — `references.list` has no
            server-side search, and InventoryFilterChips resolves id → name from that same full
            list — so narrowing a field is a local filter over already-loaded options, not a
            request. «Стан» below keeps none: three fixed options need no search. */}
        <Select
          aria-label={dimensionConfigs.BOOK.ariaLabel}
          showSearch={{ optionFilterProp: 'searchText' }}
          allowClear
          placeholder={dimensionConfigs.BOOK.ariaLabel}
          style={fieldWidth}
          loading={books.isLoading}
          disabled={books.isError}
          value={selectedValue(dimensionConfigs.BOOK, draft)}
          // Every book is selectable here, deactivated ones included: a book can be retired while
          // its inventory remains, and that inventory must stay findable. This is the filter's own,
          // deliberately different treatment from a form's select, which disables an inactive entry
          // instead.
          options={optionsFor('BOOK')}
          // Special, unlike the other reference fields: picking a book also resets the sheet.
          onChange={(value) =>
            setDraft({
              ...withDimensionValue({ draft, config: dimensionConfigs.BOOK, value }),
              sheet: '',
            })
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
          aria-label={dimensionConfigs.CATEGORY.ariaLabel}
          showSearch={{ optionFilterProp: 'searchText' }}
          allowClear
          placeholder={dimensionConfigs.CATEGORY.ariaLabel}
          style={fieldWidth}
          loading={categories.isLoading}
          disabled={categories.isError}
          value={selectedValue(dimensionConfigs.CATEGORY, draft)}
          // Deactivated categories stay selectable for the same reason as the book field above.
          options={optionsFor('CATEGORY')}
          onChange={(value) =>
            setDraft(withDimensionValue({ draft, config: dimensionConfigs.CATEGORY, value }))
          }
        />
        <Select
          aria-label={dimensionConfigs.SOURCE.ariaLabel}
          showSearch={{ optionFilterProp: 'searchText' }}
          allowClear
          placeholder={dimensionConfigs.SOURCE.ariaLabel}
          style={fieldWidth}
          loading={sources.isLoading}
          disabled={sources.isError}
          value={selectedValue(dimensionConfigs.SOURCE, draft)}
          // Deactivated sources stay selectable for the same reason as the book field above.
          options={optionsFor('SOURCE')}
          onChange={(value) =>
            setDraft(withDimensionValue({ draft, config: dimensionConfigs.SOURCE, value }))
          }
        />
        <Select
          aria-label={dimensionConfigs.LOCATION.ariaLabel}
          showSearch={{ optionFilterProp: 'searchText' }}
          allowClear
          placeholder={dimensionConfigs.LOCATION.ariaLabel}
          style={fieldWidth}
          loading={locations.isLoading}
          disabled={locations.isError}
          value={selectedValue(dimensionConfigs.LOCATION, draft)}
          // Deactivated locations stay selectable for the same reason as the book field above.
          options={optionsFor('LOCATION')}
          onChange={(value) =>
            setDraft(withDimensionValue({ draft, config: dimensionConfigs.LOCATION, value }))
          }
        />
        <Select
          aria-label={dimensionConfigs.PERSON.ariaLabel}
          showSearch={{ optionFilterProp: 'searchText' }}
          allowClear
          placeholder={dimensionConfigs.PERSON.ariaLabel}
          style={fieldWidth}
          loading={persons.isLoading}
          disabled={persons.isError}
          value={selectedValue(dimensionConfigs.PERSON, draft)}
          // Deactivated responsible persons stay selectable for the same reason as the book field
          // above.
          options={optionsFor('PERSON')}
          onChange={(value) =>
            setDraft(withDimensionValue({ draft, config: dimensionConfigs.PERSON, value }))
          }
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
        {showsServiceState && (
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
        {showsServiceState && (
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
