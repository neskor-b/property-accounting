import type { DocumentSearchParameters } from '../api/document-api';
import type { DocumentSearchParams } from './document-search-params';

const documentsPageSize = 20;

/**
 * Typed, UI-friendly mirror of the filter fields in `DocumentSearchParams`. An unset id filter is
 * `null` (never `undefined`) so a controlled Ant Design `Select` always has a defined value; an
 * unset date is `''` for the same reason, matching `DatePicker.RangePicker`'s controlled input.
 */
export type DocumentFilterValues = {
  readonly documentTypeId: string | null;
  readonly statusId: string | null;
  readonly registerId: string | null;
  readonly dateFrom: string;
  readonly dateTo: string;
  readonly completion: 'UNFINISHED' | 'FINAL' | null;
};

/** The subset of `DocumentSearchParams` that `documentFilterPatch` writes back to the route. */
export type DocumentFilterPatch = Pick<
  DocumentSearchParams,
  'documentTypeId' | 'statusId' | 'registerId' | 'dateFrom' | 'dateTo' | 'completion'
>;

export type DocumentFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** Resolves an id-based filter's display name. `undefined` means "name not known yet" (a
 * reference list still loading, or an id that no longer exists) — the chip for that filter is
 * then omitted rather than showing a raw id. */
export type DocumentFilterChipNames = {
  readonly documentTypeName: (documentTypeId: string) => string | undefined;
  readonly statusName: (statusId: string) => string | undefined;
  readonly registerName: (registerId: string) => string | undefined;
};

const completionLabels = {
  UNFINISHED: 'Не завершено',
  FINAL: 'Завершено',
} as const satisfies Record<NonNullable<DocumentFilterValues['completion']>, string>;

/** Converts the route's raw search params into the typed filter-values shape the filters UI reads. */
export function documentFiltersFromParams(params: DocumentSearchParams): DocumentFilterValues {
  return {
    documentTypeId: params.documentTypeId ?? null,
    statusId: params.statusId ?? null,
    registerId: params.registerId ?? null,
    dateFrom: params.dateFrom ?? '',
    dateTo: params.dateTo ?? '',
    completion: params.completion ?? null,
  };
}

/** Converts route search params (plus a computed page offset) into the request shape the search query sends over IPC. Sparse: an unset filter is omitted, never sent as `''`/`null`. */
export function documentSearchRequestFrom(
  params: DocumentSearchParams,
  offset: number,
): DocumentSearchParameters {
  return {
    query: params.query,
    ...(params.documentTypeId ? { documentTypeIds: [params.documentTypeId] } : {}),
    ...(params.statusId ? { statusId: params.statusId } : {}),
    ...(params.registerId ? { registerId: params.registerId } : {}),
    ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
    ...(params.dateTo ? { dateTo: params.dateTo } : {}),
    ...(params.completion ? { completion: params.completion } : {}),
    limit: documentsPageSize,
    offset,
  };
}

/** `''` reads as "cleared" everywhere a filter value crosses back into the route: the schema's
 * `optionalFilterText()` already normalises `''` to `undefined` on read, and a patch must not
 * write `''` back and reintroduce the inconsistency on the next round trip. */
function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/**
 * Turns the filters drawer's draft into the patch `applyFilters` merges into route `search`.
 *
 * Takes both the currently-applied filters and the draft, not the draft alone, because the
 * business rule "changing document type resets status" is a *change* rule, not a *value* rule: a
 * status only makes sense for the type it belongs to, so the moment `documentTypeId` differs
 * between `current` and `draft` — cleared, or swapped for a different type — any status carried in
 * the draft is stale and must not reach the patch, regardless of whether the draft itself already
 * cleared it. A single-argument `documentFilterPatch(draft)` could only catch the "cleared to
 * null" case; it would silently let a stale status for the old type leak through when the draft
 * still carries one after switching to a different, non-null type. Comparing against `current` is
 * what makes this a screen rule enforced once here, not a UI convention the drawer has to remember.
 */
export function documentFilterPatch(
  current: DocumentFilterValues,
  draft: DocumentFilterValues,
): DocumentFilterPatch {
  const documentTypeId = normalizedFilterValue(draft.documentTypeId);
  const documentTypeChanged = documentTypeId !== normalizedFilterValue(current.documentTypeId);

  return {
    documentTypeId,
    statusId: documentTypeChanged ? undefined : normalizedFilterValue(draft.statusId),
    registerId: normalizedFilterValue(draft.registerId),
    dateFrom: normalizedFilterValue(draft.dateFrom),
    dateTo: normalizedFilterValue(draft.dateTo),
    completion: draft.completion ?? undefined,
  };
}

function toDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

/** One chip per applied, non-default filter, in a fixed, stable order. A filter whose id-based name
 * is not yet known (`names` returns `undefined`) contributes no chip rather than showing a raw id. */
export function documentFilterChips(
  filters: DocumentFilterValues,
  names: DocumentFilterChipNames,
): readonly DocumentFilterChip[] {
  const chips: DocumentFilterChip[] = [];

  if (filters.documentTypeId !== null) {
    const name = names.documentTypeName(filters.documentTypeId);
    if (name !== undefined) {
      chips.push({ key: 'documentTypeId', label: `Тип: ${name}` });
    }
  }

  if (filters.statusId !== null) {
    const name = names.statusName(filters.statusId);
    if (name !== undefined) {
      chips.push({ key: 'statusId', label: `Статус: ${name}` });
    }
  }

  if (filters.registerId !== null) {
    const name = names.registerName(filters.registerId);
    if (name !== undefined) {
      chips.push({ key: 'registerId', label: `Журнал: ${name}` });
    }
  }

  if (filters.dateFrom !== '' || filters.dateTo !== '') {
    const from = filters.dateFrom === '' ? '…' : toDisplayDate(filters.dateFrom);
    const to = filters.dateTo === '' ? '…' : toDisplayDate(filters.dateTo);
    chips.push({ key: 'dateRange', label: `Дата: ${from} – ${to}` });
  }

  if (filters.completion !== null) {
    chips.push({ key: 'completion', label: `Завершеність: ${completionLabels[filters.completion]}` });
  }

  return chips;
}
