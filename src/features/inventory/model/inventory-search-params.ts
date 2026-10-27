import { z } from 'zod';

// `.catch` turns a hand-edited URL into a default; `.default` keeps `search` optional for callers,
// so a component may navigate to this screen without knowing its filters.
export const inventorySearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  bookId: z.string().nullable().optional().catch(undefined),
  categoryId: z.string().nullable().optional().catch(undefined),
  sourceId: z.string().nullable().optional().catch(undefined),
  sheet: z.string().optional().catch(undefined),
  locationId: z.string().optional().catch(undefined),
  personId: z.string().nullable().optional().catch(undefined),
  documentId: z.string().optional().catch(undefined),
  serviceState: z.enum(['STORED', 'PARTIAL', 'IN_SERVICE']).optional().catch(undefined),
  positiveBalanceOnly: z.literal(true).optional().catch(undefined),
  balanceServiceState: z.enum(['STORED', 'IN_SERVICE']).optional().catch(undefined),
  // Always a concrete value, never `.optional()`: the default "active" state shows no chip, yet
  // every read compares against it.
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).catch('ACTIVE').default('ACTIVE'),
  // `z.coerce` widens this field's compile-time input to `unknown` (a bad literal like
  // `search: { page: 'x' }` still compiles); kept because URL search values always arrive
  // as strings before Zod runs, and `.catch(1)` keeps the runtime value safe regardless.
  page: z.coerce.number().int().positive().catch(1).default(1),
  // Absent — by nomenclature number. A direction without a key is meaningless, so it is read only
  // together with `sortKey`.
  sortKey: z
    .enum(['NAME', 'NUMBER', 'BOOK', 'QUANTITY', 'UNIT_PRICE', 'VALUE'])
    .optional()
    .catch(undefined),
  sortDirection: z.enum(['ASC', 'DESC']).catch('ASC').default('ASC'),
  // Which balance the quantity/value columns show once a holder filter (location and/or person)
  // is applied — display only, never sent over IPC. Defaults to the holder's own share, because
  // that is what applying the filter asked to see.
  holderScope: z.enum(['HOLDER', 'TOTAL']).catch('HOLDER').default('HOLDER'),
});

export type InventorySearchParams = z.infer<typeof inventorySearchParamsSchema>;
