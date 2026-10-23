import type {
  InventoryExportListRequest,
  InventorySearchRequest,
} from '../../../shared/inventory/contract';
import type { InventorySearchParams } from './inventory-search-params';

export type InventoryServiceStateFilter = NonNullable<InventorySearchRequest['serviceState']>;

/** Shared by the drawer's options and the applied chip, so both name a state the same way. */
export const serviceStateLabels = {
  STORED: 'на зберіганні',
  PARTIAL: 'частково в експлуатації',
  IN_SERVICE: 'в експлуатації',
} as const satisfies Record<InventoryServiceStateFilter, string>;

/** Route filters mirrored for the drawer: undefined means any reference, null means missing. */
export type InventoryFilterValues = {
  readonly bookId: string | null | undefined;
  readonly categoryId: string | null | undefined;
  readonly sourceId: string | null | undefined;
  readonly sheet: string;
  readonly locationId: string | null;
  readonly personId: string | null | undefined;
  readonly documentId: string | null;
  readonly state: 'ACTIVE' | 'ARCHIVED' | 'ALL';
  readonly serviceState: InventoryServiceStateFilter | null;
  readonly positiveBalanceOnly?: true;
  readonly balanceServiceState?: 'STORED' | 'IN_SERVICE';
};

/** The subset of `InventorySearchParams` that `inventoryFilterPatch` writes back to the route. */
export type InventoryFilterPatch = Pick<
  InventorySearchParams,
  | 'bookId'
  | 'categoryId'
  | 'sourceId'
  | 'sheet'
  | 'locationId'
  | 'personId'
  | 'documentId'
  | 'state'
  | 'serviceState'
  | 'positiveBalanceOnly'
  | 'balanceServiceState'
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
  readonly sourceName: (sourceId: string) => string | undefined;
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
export function inventoryFiltersFromParams(
  params: Pick<
    InventorySearchParams,
    | 'bookId'
    | 'categoryId'
    | 'sourceId'
    | 'sheet'
    | 'locationId'
    | 'personId'
    | 'documentId'
    | 'state'
  > &
    Partial<
      Pick<InventorySearchParams, 'serviceState' | 'positiveBalanceOnly' | 'balanceServiceState'>
    >,
): InventoryFilterValues {
  return {
    bookId: params.bookId,
    categoryId: params.categoryId,
    sourceId: params.sourceId,
    sheet: params.sheet ?? '',
    locationId: params.locationId ?? null,
    personId: params.personId,
    documentId: params.documentId ?? null,
    state: params.state,
    serviceState: params.serviceState ?? null,
    positiveBalanceOnly: params.positiveBalanceOnly,
    balanceServiceState: params.balanceServiceState,
  };
}

/** The filter part of every request that reads the list: sparse, an unset filter is omitted, never
 * sent as `''`/`null`; `state` is omitted for its default `'ACTIVE'` too, since the backend
 * already defaults to it when absent (`normalizeInventoryFilters` in
 * `src/application/inventory/inventory-filters.ts`) — sending it explicitly would just be a second
 * way to say the same thing. The list, its export and the card picker all build it here. */
export function inventoryFilterRequestFields(
  filters: InventoryFilterValues,
): Pick<
  InventoryExportListRequest,
  | 'bookId'
  | 'categoryId'
  | 'sourceId'
  | 'sheet'
  | 'locationId'
  | 'personId'
  | 'documentId'
  | 'state'
  | 'serviceState'
  | 'positiveBalanceOnly'
  | 'balanceServiceState'
> {
  return {
    ...(filters.bookId !== undefined ? { bookId: filters.bookId } : {}),
    ...(filters.categoryId !== undefined ? { categoryId: filters.categoryId } : {}),
    ...(filters.sourceId !== undefined ? { sourceId: filters.sourceId } : {}),
    ...(filters.sheet ? { sheet: filters.sheet } : {}),
    ...(filters.locationId ? { locationId: filters.locationId } : {}),
    ...(filters.personId !== undefined ? { personId: filters.personId } : {}),
    ...(filters.documentId ? { documentId: filters.documentId } : {}),
    ...(filters.state !== 'ACTIVE' ? { state: filters.state } : {}),
    positiveBalanceOnly: filters.positiveBalanceOnly,
    balanceServiceState: filters.balanceServiceState,
    ...(filters.serviceState ? { serviceState: filters.serviceState } : {}),
  };
}

/** Converts route search params and page bounds into the request shape the search
 * query sends over IPC. */
export function inventorySearchRequestFrom(
  params: InventorySearchParams,
  pagination: { readonly offset: number; readonly limit: number },
): InventorySearchRequest {
  return {
    query: params.query,
    ...inventoryFilterRequestFields(inventoryFiltersFromParams(params)),
    ...(params.sortKey ? { sort: { key: params.sortKey, direction: params.sortDirection } } : {}),
    ...pagination,
  };
}

/** Same sparse filters as `inventorySearchRequestFrom`, without pagination: the export reads the
 * whole current selection, in the same scope the screen shows it. Takes the typed `filters` a page
 * already has, not raw route params — a page calls this from its own `useInventorySearch()`
 * result, not from the route directly. */
export function inventoryExportListRequestFrom(
  query: string,
  filters: InventoryFilterValues,
  holderScope: InventoryHolderScope,
): InventoryExportListRequest {
  return {
    query,
    ...inventoryFilterRequestFields(filters),
    holderScope,
  };
}

/** `''` reads as "cleared" everywhere a filter value crosses back into the route: the schema
 * leaves an absent id/sheet filter as `undefined`, and a patch must not write `''` back and
 * reintroduce the inconsistency on the next round trip. */
function normalizedFilterValue(value: string | null): string | undefined {
  return value === null || value === '' ? undefined : value;
}

/**
 * Turns the filters drawer's draft into the patch `applyFilters` merges into route `search`.
 * Drops `sheet` when the draft itself has no book, judged on the draft alone and never against
 * what the route currently holds, so a book and its sheet chosen together both survive.
 * See architecture.md, "Фільтр аркуша — точний збіг, перевірений у застосунковій зоні".
 */
export function inventoryFilterPatch(draft: InventoryFilterValues): InventoryFilterPatch {
  const bookId = draft.bookId === '' ? undefined : draft.bookId;

  return {
    bookId,
    categoryId: draft.categoryId === '' ? undefined : draft.categoryId,
    sourceId: draft.sourceId === '' ? undefined : draft.sourceId,
    sheet: !bookId ? undefined : normalizedFilterValue(draft.sheet),
    locationId: normalizedFilterValue(draft.locationId),
    personId: draft.personId === '' ? undefined : draft.personId,
    documentId: normalizedFilterValue(draft.documentId),
    state: draft.state,
    serviceState: draft.serviceState ?? undefined,
    positiveBalanceOnly: draft.positiveBalanceOnly,
    balanceServiceState: draft.balanceServiceState,
  };
}

/** Every filter unset: the state a screen returns to on «Скинути фільтри». */
export const clearedFilterValues: InventoryFilterValues = {
  bookId: undefined,
  categoryId: undefined,
  sourceId: undefined,
  sheet: '',
  locationId: null,
  personId: undefined,
  documentId: null,
  state: 'ACTIVE',
  serviceState: null,
  positiveBalanceOnly: undefined,
  balanceServiceState: undefined,
};

/** Whether any filter differs from its cleared value; `true` means chips are on screen. */
export function hasAppliedFilters(filters: InventoryFilterValues): boolean {
  return (Object.keys(clearedFilterValues) as (keyof InventoryFilterValues)[]).some(
    (key) => filters[key] !== clearedFilterValues[key],
  );
}

/** The filters after clearing exactly one of them; clearing the book also clears its sheet, as
 * the apply path does. */
export function filtersAfterClearing(
  filters: InventoryFilterValues,
  key: keyof InventoryFilterValues,
): InventoryFilterValues {
  return key === 'bookId'
    ? { ...filters, bookId: undefined, sheet: '' }
    : { ...filters, [key]: clearedFilterValues[key] };
}

/** One chip per applied, non-default filter, in a fixed, stable order. A filter whose id-based
 * name is not yet known (`names` returns `undefined`) contributes no chip rather than showing a
 * raw id. The default `state: 'ACTIVE'` contributes no chip. */
export function inventoryFilterChips(
  filters: InventoryFilterValues,
  names: InventoryFilterChipNames,
): readonly InventoryFilterChip[] {
  const chips: InventoryFilterChip[] = [];

  if (typeof filters.bookId === 'string') {
    const name = names.bookName(filters.bookId);
    if (name !== undefined) {
      chips.push({ key: 'bookId', label: `Книга: ${name}` });
    }
  }

  if (typeof filters.categoryId === 'string') {
    const name = names.categoryName(filters.categoryId);
    if (name !== undefined) {
      chips.push({ key: 'categoryId', label: `Категорія: ${name}` });
    }
  }

  if (typeof filters.sourceId === 'string') {
    const name = names.sourceName(filters.sourceId);
    if (name !== undefined) {
      chips.push({ key: 'sourceId', label: `Джерело: ${name}` });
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

  if (typeof filters.personId === 'string') {
    const name = names.personName(filters.personId);
    if (name !== undefined) {
      chips.push({ key: 'personId', label: `Особа: ${name}` });
    }
  }

  if (filters.state !== 'ACTIVE') {
    chips.push({ key: 'state', label: `Стан: ${stateLabels[filters.state]}` });
  }

  if (filters.serviceState !== null) {
    chips.push({
      key: 'serviceState',
      label: `Експлуатація: ${serviceStateLabels[filters.serviceState]}`,
    });
  }

  if (filters.documentId !== null) {
    const name = names.documentName(filters.documentId);
    if (name !== undefined) {
      chips.push({ key: 'documentId', label: `Документ: ${name}` });
    }
  }

  for (const [key, label] of [
    ['bookId', 'Книга: не зазначено'],
    ['categoryId', 'Категорія: не зазначено'],
    ['sourceId', 'Джерело: не зазначено'],
    ['personId', 'Особа: не закріплено'],
  ] as const) {
    if (filters[key] === null) chips.push({ key, label });
  }
  if (filters.positiveBalanceOnly)
    chips.push({ key: 'positiveBalanceOnly', label: 'Лише позитивний залишок' });
  if (filters.balanceServiceState)
    chips.push({
      key: 'balanceServiceState',
      label: `Частка: ${serviceStateLabels[filters.balanceServiceState]}`,
    });
  return chips;
}

/** A location and/or a person filter narrows the list to a holder's balance. The backend fills `holderQuantityMilli`/`holderValueMinor` under exactly
 * this same condition, so this is also the switch's visibility rule. */
export function hasAppliedHolderFilter(filters: InventoryFilterValues): boolean {
  return filters.locationId !== null || filters.personId !== undefined;
}

/** Names the balance a "Кількість"/«Загальна вартість» column currently shows, for the column
 * header, so it always says whose number it is. `null` means no holder filter is applied, so the column stays unqualified as it always was.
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
  if (typeof filters.personId === 'string') {
    const name = names.personName(filters.personId);
    if (name !== undefined) {
      holderNames.push(name);
    }
  }
  if (filters.personId === null) holderNames.push('не закріплено');
  return holderNames.length > 0 ? holderNames.join(', ') : null;
}
