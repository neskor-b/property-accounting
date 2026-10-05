import type { InventoryExportListRequest, InventorySearchRequest } from '../../../shared/schemas';
import type { InventorySearchParams } from './inventory-search-params';

// This module keeps its own page-size constant private (an implementation detail of
// `inventorySearchRequestFrom`'s `limit`); `useInventorySearch` independently needs the same
// number for offset math and for the `pageSize` it hands to the table, so it keeps its own copy
// rather than reaching into this module's internals (mirrors documents' equivalent pair).
const inventoryPageSize = 20;

export type InventoryServiceStateFilter = NonNullable<InventorySearchRequest['serviceState']>;

/** Shared by the drawer's options and the applied chip, so both name a state the same way. */
export const serviceStateLabels = {
  STORED: 'на зберіганні',
  IN_SERVICE: 'в експлуатації',
  WITHDRAWN: 'знято з експлуатації',
} as const satisfies Record<InventoryServiceStateFilter, string>;

/**
 * Typed, UI-friendly mirror of the filter fields in `InventorySearchParams`. An unset id filter is
 * `null` (never `undefined`) so a controlled Ant Design `Select` always has a defined value;
 * `sheet` is `''` for the same reason, matching a controlled text input. `state` is always one of
 * the three concrete enum values — it has no "unset" concept the way the id filters do.
 */
export type InventoryFilterValues = {
  readonly bookId: string | null;
  readonly categoryId: string | null;
  readonly sheet: string;
  readonly locationId: string | null;
  readonly personId: string | null;
  readonly documentId: string | null;
  readonly state: 'ACTIVE' | 'ARCHIVED' | 'ALL';
  readonly serviceState: InventoryServiceStateFilter | null;
};

/** The subset of `InventorySearchParams` that `inventoryFilterPatch` writes back to the route. */
export type InventoryFilterPatch = Pick<
  InventorySearchParams,
  'bookId' | 'categoryId' | 'sheet' | 'locationId' | 'personId' | 'documentId' | 'state' | 'serviceState'
>;

export type InventoryFilterChip = {
  readonly key: string;
  readonly label: string;
};

/** Which balance the list's quantity/value columns show once a holder filter is applied. Mirrors
 * `InventorySearchParams['holderScope']` — kept as its own type so model functions that only need
 * the scope, not the whole params shape, can say so. */
export type InventoryHolderScope = 'HOLDER' | 'TOTAL';

/** Resolves an id-based filter's display name. `undefined` means "name not known yet" (a
 * reference list still loading, or an id that no longer exists) — the chip for that filter is
 * then omitted rather than showing a raw id. */
export type InventoryFilterChipNames = {
  readonly bookName: (bookId: string) => string | undefined;
  readonly categoryName: (categoryId: string) => string | undefined;
  readonly locationName: (locationId: string) => string | undefined;
  readonly personName: (personId: string) => string | undefined;
  /** A document that no longer exists still gets a chip, so the filter can be removed (§8.7). */
  readonly documentName: (documentId: string) => string | undefined;
};

const stateLabels = {
  ARCHIVED: 'Архівні',
  ALL: 'Усі',
} as const satisfies Partial<Record<InventoryFilterValues['state'], string>>;

/** Converts the route's raw search params into the typed filter-values shape the filters UI reads. */
export function inventoryFiltersFromParams(params: InventorySearchParams): InventoryFilterValues {
  return {
    bookId: params.bookId ?? null,
    categoryId: params.categoryId ?? null,
    sheet: params.sheet ?? '',
    locationId: params.locationId ?? null,
    personId: params.personId ?? null,
    documentId: params.documentId ?? null,
    state: params.state,
    serviceState: params.serviceState ?? null,
  };
}

/** Converts route search params (plus a computed page offset) into the request shape the search
 * query sends over IPC. Sparse: an unset filter is omitted, never sent as `''`/`null`; `state` is
 * omitted for its default `'ACTIVE'` too, since the backend already defaults to it when absent
 * (`normalizeInventorySearch` in `src/application/use-cases/inventory/inventory-filters.ts`) — sending it explicitly would just be a second way to say
 * the same thing. */
export function inventorySearchRequestFrom(
  params: InventorySearchParams,
  offset: number,
): InventorySearchRequest {
  return {
    query: params.query,
    ...(params.bookId ? { bookId: params.bookId } : {}),
    ...(params.categoryId ? { categoryId: params.categoryId } : {}),
    ...(params.sheet ? { sheet: params.sheet } : {}),
    ...(params.locationId ? { locationId: params.locationId } : {}),
    ...(params.personId ? { personId: params.personId } : {}),
    ...(params.documentId ? { documentId: params.documentId } : {}),
    ...(params.state !== 'ACTIVE' ? { state: params.state } : {}),
    ...(params.serviceState ? { serviceState: params.serviceState } : {}),
    limit: inventoryPageSize,
    offset,
  };
}

/** The filters a FILTER start-service target carries: the export's filters without `holderScope`. */
export type InventoryListFilterRequest = Omit<InventoryExportListRequest, 'holderScope'>;

/** Same sparse filters as `inventorySearchRequestFrom`, without pagination: the whole current
 * selection, as both the export and «Вибрати всі за фільтром» address it. Takes the typed `filters`
 * a page already has, not raw route params — a page calls this from its own `useInventorySearch()`
 * result, not from the route directly. */
export function inventoryListFilterRequestFrom(
  query: string,
  filters: InventoryFilterValues,
): InventoryListFilterRequest {
  return {
    query,
    ...(filters.bookId ? { bookId: filters.bookId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.sheet ? { sheet: filters.sheet } : {}),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
    ...(filters.personId ? { personId: filters.personId } : {}),
    ...(filters.documentId ? { documentId: filters.documentId } : {}),
    ...(filters.state !== 'ACTIVE' ? { state: filters.state } : {}),
    ...(filters.serviceState ? { serviceState: filters.serviceState } : {}),
  };
}

/** The export reads the whole current selection, in the same scope the screen shows it. */
export function inventoryExportListRequestFrom(
  query: string,
  filters: InventoryFilterValues,
  holderScope: InventoryHolderScope,
): InventoryExportListRequest {
  return { ...inventoryListFilterRequestFrom(query, filters), holderScope };
}

/** `''` reads as "cleared" everywhere a filter value crosses back into the route: the schema
 * leaves an absent id/sheet filter as `undefined`, and a patch must not write `''` back and
 * reintroduce the inconsistency on the next round trip. */
function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/**
 * Turns the filters drawer's draft into the patch `applyFilters` merges into route `search`.
 *
 * "A sheet only makes sense within the book it belongs to" (decision 36: "аркуш без книги
 * ігнорується") is a *value* rule on the draft alone, not a rule about what used to be applied:
 * this is the exact same shape of rule as documents' type→status relationship, and
 * `documentFilterPatch` originally got it wrong by comparing the draft's own field against
 * whatever was *previously applied* on the route — which silently dropped a status the user had
 * just chosen together with its type on the very first Apply (see that module's doc comment for
 * the full account). This function is single-argument and value-only from the start: it strips
 * `sheet` only when the draft's own `bookId` is falsy/absent, never by comparing `draft.bookId`
 * against anything currently on the route. A freshly chosen book and a valid sheet for it, picked
 * together in one drawer session, both survive unchanged.
 */
export function inventoryFilterPatch(draft: InventoryFilterValues): InventoryFilterPatch {
  const bookId = normalizedFilterValue(draft.bookId);

  return {
    bookId,
    categoryId: normalizedFilterValue(draft.categoryId),
    sheet: bookId === undefined ? undefined : normalizedFilterValue(draft.sheet),
    locationId: normalizedFilterValue(draft.locationId),
    personId: normalizedFilterValue(draft.personId),
    documentId: normalizedFilterValue(draft.documentId),
    state: draft.state,
    serviceState: draft.serviceState ?? undefined,
  };
}

/** One chip per applied, non-default filter, in a fixed, stable order. A filter whose id-based
 * name is not yet known (`names` returns `undefined`) contributes no chip rather than showing a
 * raw id. The default `state: 'ACTIVE'` contributes no chip (decision 32). */
export function inventoryFilterChips(
  filters: InventoryFilterValues,
  names: InventoryFilterChipNames,
): readonly InventoryFilterChip[] {
  const chips: InventoryFilterChip[] = [];

  if (filters.bookId !== null) {
    const name = names.bookName(filters.bookId);
    if (name !== undefined) {
      chips.push({ key: 'bookId', label: `Книга: ${name}` });
    }
  }

  if (filters.categoryId !== null) {
    const name = names.categoryName(filters.categoryId);
    if (name !== undefined) {
      chips.push({ key: 'categoryId', label: `Категорія: ${name}` });
    }
  }

  if (filters.sheet !== '') {
    chips.push({ key: 'sheet', label: `Аркуш: ${filters.sheet}` });
  }

  if (filters.locationId !== null) {
    const name = names.locationName(filters.locationId);
    if (name !== undefined) {
      chips.push({ key: 'locationId', label: `Склад: ${name}` });
    }
  }

  if (filters.personId !== null) {
    const name = names.personName(filters.personId);
    if (name !== undefined) {
      chips.push({ key: 'personId', label: `Особа: ${name}` });
    }
  }

  if (filters.state !== 'ACTIVE') {
    chips.push({ key: 'state', label: `Стан: ${stateLabels[filters.state]}` });
  }

  if (filters.serviceState !== null) {
    chips.push({ key: 'serviceState', label: `Експлуатація: ${serviceStateLabels[filters.serviceState]}` });
  }

  if (filters.documentId !== null) {
    const name = names.documentName(filters.documentId);
    if (name !== undefined) {
      chips.push({ key: 'documentId', label: `Документ: ${name}` });
    }
  }

  return chips;
}

/** A location and/or a person filter narrows the list to a holder's balance (decision 126: one
 * rule, both filters). The backend fills `holderQuantityMilli`/`holderValueMinor` under exactly
 * this same condition, so this is also the switch's visibility rule. */
export function hasAppliedHolderFilter(filters: InventoryFilterValues): boolean {
  return filters.locationId !== null || filters.personId !== null;
}

/** Names the balance a "Кількість"/«Загальна вартість» column currently shows, for the column
 * header (decision 124 — the header must say whose number it is, never leave it ambiguous).
 * `null` means no holder filter is applied, so the column stays unqualified as it always was.
 * Under `TOTAL` the header just says "усього"; under `HOLDER` it names the applied location
 * and/or person by their own resolved name, not a possessive phrase — a free-text name typed by
 * the user cannot be declined into Ukrainian's genitive case reliably. */
export function describeHolderScope(
  filters: InventoryFilterValues,
  scope: InventoryHolderScope,
  names: Pick<InventoryFilterChipNames, 'locationName' | 'personName'>,
): string | null {
  if (!hasAppliedHolderFilter(filters)) {
    return null;
  }
  if (scope === 'TOTAL') {
    return 'усього';
  }
  const holderNames: string[] = [];
  if (filters.locationId !== null) {
    const name = names.locationName(filters.locationId);
    if (name !== undefined) {
      holderNames.push(name);
    }
  }
  if (filters.personId !== null) {
    const name = names.personName(filters.personId);
    if (name !== undefined) {
      holderNames.push(name);
    }
  }
  return holderNames.length > 0 ? holderNames.join(', ') : null;
}
