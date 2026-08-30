import { FilterChips } from '../../../../renderer/lib/components';
import { useReferenceOptions } from '../../../references';
import { inventoryFilterChips, type InventoryFilterValues } from '../../model/inventory-list-filters';

// The applied filters and their removal handlers are the list screen's route-backed state, owned
// by `useInventorySearch` (docs/rules/renderer.md §2, §6b). This component never reads the route
// or any drawer draft itself: it only turns `filters` into chip descriptors and reports removal
// upward, the same convention `InventoryFilterDrawer` follows for its own props.
type InventoryFilterChipsProps = {
  readonly filters: InventoryFilterValues;
  readonly clearFilter: (key: keyof InventoryFilterValues) => void;
  readonly clearFilters: () => void;
};

export function InventoryFilterChips({ filters, clearFilter, clearFilters }: InventoryFilterChipsProps) {
  const books = useReferenceOptions('ACCOUNTING_BOOK');
  const locations = useReferenceOptions('LOCATION');
  const persons = useReferenceOptions('RESPONSIBLE_PERSON');

  const chips = inventoryFilterChips(filters, {
    bookName: (bookId) => books.data?.find((book) => book.id === bookId)?.name,
    locationName: (locationId) => locations.data?.find((location) => location.id === locationId)?.name,
    personName: (personId) => persons.data?.find((person) => person.id === personId)?.name,
  });

  return (
    <FilterChips
      chips={chips.map((chip) => ({
        ...chip,
        // `inventoryFilterChips` keys its chips exactly the way `clearFilter` expects
        // ('bookId' | 'sheet' | 'locationId' | 'personId' | 'state'); the cast just recovers that
        // narrower type from the chip's own, deliberately plain `string` key.
        onRemove: () => clearFilter(chip.key as keyof InventoryFilterValues),
      }))}
      onClearAll={clearFilters}
    />
  );
}
