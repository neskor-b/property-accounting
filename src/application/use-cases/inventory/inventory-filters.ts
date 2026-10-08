import type { InventoryFilters, InventorySearch } from '../../ports/catalog-repositories';

const DEFAULT_PAGE_LIMIT = 50;
const MAXIMUM_PAGE_LIMIT = 200;

export function normalizeInventorySearch(query: InventorySearch): InventorySearch {
  const requestedLimit = Number.isFinite(query.limit)
    ? (query.limit ?? DEFAULT_PAGE_LIMIT)
    : DEFAULT_PAGE_LIMIT;
  const requestedOffset = Number.isFinite(query.offset) ? (query.offset ?? 0) : 0;
  // Decision 36: a sheet only means something within a chosen book, so a sheet
  // filter without a book — or a blank sheet — is not a filter at all.
  const trimmedSheet = query.sheet?.trim();
  const sheet = query.bookId && trimmedSheet ? trimmedSheet : undefined;
  return {
    ...query,
    query: query.query.trim(),
    limit: Math.min(Math.max(Math.trunc(requestedLimit), 1), MAXIMUM_PAGE_LIMIT),
    offset: Math.max(Math.trunc(requestedOffset), 0),
    state: query.state ?? 'ACTIVE',
    sheet,
    ...(query.ids === undefined ? {} : { ids: [...new Set(query.ids)] }),
  };
}

/** The whole filtered selection means what the screen's page means: the same normalization,
 * without pagination. Export and a bulk action over that selection both read it. */
export function normalizeInventoryFilters(filters: InventoryFilters): InventoryFilters {
  const normalized = normalizeInventorySearch(filters);
  return {
    query: normalized.query,
    bookId: normalized.bookId,
    categoryId: normalized.categoryId,
    sheet: normalized.sheet,
    locationId: normalized.locationId,
    personId: normalized.personId,
    documentId: normalized.documentId,
    state: normalized.state,
    serviceState: normalized.serviceState,
  };
}
