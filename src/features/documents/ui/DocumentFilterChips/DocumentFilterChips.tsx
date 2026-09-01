import { FilterChips } from '../../../../renderer/lib/components';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../../document-types';
import { useReferenceOptions } from '../../../references';
import { documentFilterChips, type DocumentFilterValues } from '../../model/document-list-filters';

// The applied filters and their removal handlers are the list screen's route-backed state, owned
// by `useDocumentSearch` (docs/rules/renderer.md §2, §6b). This component never reads the route or
// any drawer draft itself: it only turns `filters` into chip descriptors and reports removal
// upward, the same convention `DocumentFilterDrawer` follows for its own props.
type DocumentFilterChipsProps = {
  readonly filters: DocumentFilterValues;
  readonly clearFilter: (key: keyof DocumentFilterValues | 'dateRange') => void;
  readonly clearFilters: () => void;
};

export function DocumentFilterChips({
  filters,
  clearFilter,
  clearFilters,
}: DocumentFilterChipsProps) {
  const documentTypes = useDocumentTypes(true);
  // Statuses belong to the *applied* document type, never a drawer draft: chips only ever describe
  // applied state (docs/rules/renderer.md §6b — "Chips read from the route, never from the draft").
  const statuses = useDocumentTypeStatuses(filters.documentTypeId);
  const registers = useReferenceOptions('DOCUMENT_REGISTER');

  const chips = documentFilterChips(filters, {
    documentTypeName: (documentTypeId) =>
      documentTypes.data?.find((type) => type.id === documentTypeId)?.name,
    statusName: (statusId) =>
      statuses.data?.find((status) => status.statusId === statusId)?.statusName,
    registerName: (registerId) =>
      registers.data?.find((register) => register.id === registerId)?.name,
  });

  return (
    <FilterChips
      chips={chips.map((chip) => ({
        ...chip,
        // `documentFilterChips` keys its chips exactly the way `clearFilter` expects
        // ('documentTypeId' | 'statusId' | 'registerId' | 'completion' | 'dateRange'); the cast
        // just recovers that narrower type from the chip's own, deliberately plain `string` key.
        onRemove: () => clearFilter(chip.key as keyof DocumentFilterValues | 'dateRange'),
      }))}
      onClearAll={clearFilters}
    />
  );
}
