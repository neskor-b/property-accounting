import { Flex, Segmented } from 'antd';
import { FilterChips } from '../../../../renderer/lib/components';
import { useDocumentLabel } from '../../../documents';
import { useReferenceOptions } from '../../../references';
import {
  hasAppliedHolderFilter,
  inventoryFilterChips,
  type InventoryFilterValues,
  type InventoryHolderScope,
} from '../../model/inventory-list-filters';

const holderScopeOptions = [
  { label: 'Тримача', value: 'HOLDER' },
  { label: 'Усього', value: 'TOTAL' },
] as const;

// Turns the applied filters into chips and reports removal upward.
type InventoryFilterChipsProps = {
  readonly filters: InventoryFilterValues;
  readonly clearFilter: (key: keyof InventoryFilterValues) => void;
  readonly clearFilters: () => void;
  /** Both or neither: a screen with no choice between a holder's and a card's balance omits them. */
  readonly holderScope?: InventoryHolderScope;
  readonly onHolderScopeChange?: (scope: InventoryHolderScope) => void;
};

export function InventoryFilterChips({
  filters,
  clearFilter,
  clearFilters,
  holderScope,
  onHolderScopeChange,
}: InventoryFilterChipsProps) {
  const books = useReferenceOptions('ACCOUNTING_BOOK');
  const categories = useReferenceOptions('INVENTORY_CATEGORY');
  const sources = useReferenceOptions('INVENTORY_SOURCE');
  const locations = useReferenceOptions('LOCATION');
  const persons = useReferenceOptions('RESPONSIBLE_PERSON');
  const document = useDocumentLabel(filters.documentId);

  const chips = inventoryFilterChips(filters, {
    bookName: (bookId) => books.data?.find((book) => book.id === bookId)?.name,
    categoryName: (categoryId) =>
      categories.data?.find((category) => category.id === categoryId)?.name,
    sourceName: (sourceId) => sources.data?.find((source) => source.id === sourceId)?.name,
    locationName: (locationId) =>
      locations.data?.find((location) => location.id === locationId)?.name,
    personName: (personId) => persons.data?.find((person) => person.id === personId)?.name,
    documentName: () => (document.isMissing ? 'не знайдено' : document.label),
  });
  const scopeSwitchShown =
    hasAppliedHolderFilter(filters) &&
    holderScope !== undefined &&
    onHolderScopeChange !== undefined;

  if (chips.length === 0 && !scopeSwitchShown) {
    return null;
  }

  return (
    <Flex gap="middle" align="center" wrap="wrap" style={{ alignItems: 'center' }}>
      <FilterChips
        chips={chips.map((chip) => ({
          ...chip,
          // `inventoryFilterChips` keys its chips exactly the way `clearFilter` expects
          // ('bookId' | 'categoryId' | 'sourceId' | 'sheet' | 'locationId' | 'personId' | 'documentId' | 'state' | 'serviceState'); the cast just recovers that
          // narrower type from the chip's own, deliberately plain `string` key.
          onRemove: () => clearFilter(chip.key as keyof InventoryFilterValues),
        }))}
        onClearAll={clearFilters}
      />
      {scopeSwitchShown && (
        <Segmented
          aria-label="Кількість і вартість — тримача чи всієї картки"
          value={holderScope}
          onChange={(value) => onHolderScopeChange?.(value as InventoryHolderScope)}
          options={[...holderScopeOptions]}
          style={{ alignSelf: 'center' }}
        />
      )}
    </Flex>
  );
}
