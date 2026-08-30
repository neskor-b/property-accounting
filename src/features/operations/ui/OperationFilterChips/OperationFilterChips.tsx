import { FilterChips } from '../../../../renderer/lib/components';
import { useOperationTypes } from '../../../operation-types';
import {
  operationFilterChips,
  type OperationFilterValues,
} from '../../model/operation-list-filters';

// Chips read from the route, never from the drawer's draft (docs/rules/renderer.md §6b).
type OperationFilterChipsProps = {
  readonly filters: OperationFilterValues;
  readonly clearFilter: (key: keyof OperationFilterValues | 'dateRange') => void;
  readonly clearFilters: () => void;
};

export function OperationFilterChips({
  filters,
  clearFilter,
  clearFilters,
}: OperationFilterChipsProps) {
  // `true`: a chip for a deactivated operation type still needs that type's name to render.
  const operationTypes = useOperationTypes(true);

  const chips = operationFilterChips(filters, {
    operationTypeName: (operationTypeId) =>
      operationTypes.data?.find((type) => type.id === operationTypeId)?.name,
  });

  return (
    <FilterChips
      chips={chips.map((chip) => ({
        ...chip,
        // `operationFilterChips` keys each chip exactly as `clearFilter` expects; this cast only
        // narrows that intentionally plain `string` back to its known key type.
        onRemove: () => clearFilter(chip.key as keyof OperationFilterValues | 'dateRange'),
      }))}
      onClearAll={clearFilters}
    />
  );
}
