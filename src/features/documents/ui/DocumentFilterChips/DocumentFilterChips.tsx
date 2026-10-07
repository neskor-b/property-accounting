import { FilterChips } from '../../../../renderer/lib/components';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../../document-types';
import { useReferenceOptions } from '../../../references';
import { documentFilterChips, type DocumentFilterValues } from '../../model/document-list-filters';

// Turns the applied filters into chips and reports removal upward.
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
  // Statuses of the applied document type, not of a drawer draft.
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
