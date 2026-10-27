import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import type { PageDto } from '../page';
import type { OperationStateDto } from '../operations/contract';
import { identifierRequestSchema, identifierSchema } from '../ipc/identifier';
import { type MovementPrimitive } from '../operations/movement';

const optionalTextSchema = z.string().nullable();
const pageLimitSchema = z.number().int().positive().max(200).optional();
const pageOffsetSchema = z.number().int().nonnegative().optional();

/** Incoming references to a card; operations count once even when several lines name it. */
export type InventoryUsageLinkDto =
  | { readonly code: 'OPERATION'; readonly count: number; readonly draftCount: number }
  | { readonly code: 'DOCUMENT'; readonly count: number }
  | { readonly code: 'BALANCE'; readonly count: number };

/** All current kinds of incoming references; an empty list means the card is unused. */
export type InventoryUsageDto = { readonly links: readonly InventoryUsageLinkDto[] };

type ServiceTermPartsDto = {
  readonly years: number;
  readonly months: number;
  readonly days: number;
};

/** Service state of a card by positive shares: `NONE` — no state, `STORED` — everything in
 * storage, `IN_SERVICE` — everything in service, `PARTIAL` — part of it (quantity in thousandths).
 * `since` and `term` — the earliest start. Dates are YYYY-MM-DD. */
export type InventoryServiceStateDto =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'STORED' }
  | { readonly kind: 'IN_SERVICE'; readonly term: ServiceTermPartsDto; readonly since: string }
  | {
      readonly kind: 'PARTIAL';
      readonly inServiceMilli: number;
      readonly totalMilli: number;
      readonly term: ServiceTermPartsDto;
      readonly since: string;
    };

export type InventorySummaryDto = {
  readonly id: string;
  readonly nomenclatureNumber: string;
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly bookId: string | null;
  readonly bookName: string | null;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly sourceId: string | null;
  readonly sourceName: string | null;
  readonly sheet: string | null;
  readonly isActive: boolean;
  readonly serviceState: InventoryServiceStateDto;
  readonly serviceStateText: string;
  readonly totalQuantityMilli: number;
  readonly totalValueMinor: number;
  /** Balance within the applied holder filter (place and/or person); `null` when neither is
   * applied. */
  readonly holderQuantityMilli: number | null;
  readonly holderValueMinor: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/** One share of a card: a holder's balance of one launch. */
export type InventoryHolderDto = {
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  /** Calendar date identifying the share; `null` — in storage. */
  readonly servedSince: string | null;
  readonly serviceText: string;
  /** How long the share has been in service, e.g. «9 місяців»; `null` for a stored share. */
  readonly servicePeriodText: string | null;
  readonly quantityMilli: number;
  readonly valueMinor: number;
};

/** One current share of a card; the holder fields identify it, `inventoryItemId` names its card. */
export type InventoryShareDto = { readonly inventoryItemId: string } & InventoryHolderDto;

export type InventoryCardDto = InventorySummaryDto & {
  /** One row per share: place, person, start. */
  readonly holderDistribution: readonly InventoryHolderDto[];
  readonly operationHistory: readonly InventoryOperationDto[];
  readonly documents: readonly InventoryDocumentDto[];
};

export type InventoryOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly quantityMilli: number;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  /** Start date of the share on each side of the row; `null` — in storage or there is no party. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly note: string | null;
  readonly editedAt: string | null;
};

export type InventoryDocumentDto = {
  readonly id: string;
  readonly documentTypeId: string;
  readonly documentTypeName: string;
  readonly number: string | null;
  readonly documentDate: string | null;
  readonly statusId: string;
  readonly statusName: string;
  readonly isSigned: boolean;
  readonly operationCount: number;
  readonly isManuallyLinked: boolean;
  readonly note: string | null;
};

export type InventoryExportOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | { readonly status: 'CREATED'; readonly filePath: string; readonly rowCount: number };

/** `REVEALED` — the system could not be asked to open the file, so it is shown in its folder. */
export type InventoryExportOpenOutcomeDto = {
  readonly status: 'OPENED' | 'REVEALED';
};

/** A share whose balance on the date came out negative, because an operation was entered with a
 * date earlier than the receipt it depends on. `quantityMilli` is negative. */
export type InventoryAsOfContradictionDto = {
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly locationName: string;
  readonly personName: string | null;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/** A page of the catalog as of a date, plus the shares the date's journal left negative. */
export type InventoryAsOfPageDto = PageDto<InventorySummaryDto> & {
  readonly contradictions: readonly InventoryAsOfContradictionDto[];
};

/** Quantities and values of one holder, one card or the whole statement over a period. A `null`
 * opening or closing value means the balance is negative (operations entered with back dates)
 * and is not valued. */
export type InventoryTurnoverFiguresDto = {
  readonly openingMilli: number;
  readonly receivedMilli: number;
  readonly issuedMilli: number;
  readonly closingMilli: number;
  readonly openingValueMinor: number | null;
  readonly receivedValueMinor: number;
  readonly issuedValueMinor: number;
  readonly closingValueMinor: number | null;
};

/** One holder (place and person) of a card with its turnover. */
export type InventoryTurnoverHolderDto = InventoryTurnoverFiguresDto & {
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  readonly hasContradiction: boolean;
};

/** A card with its shown holders; `figures` sums them, counting a missing value as zero. */
export type InventoryTurnoverItemDto = {
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly inventoryNumber: string | null;
  readonly name: string;
  readonly unit: string;
  readonly unitPriceMinor: number;
  readonly figures: InventoryTurnoverFiguresDto;
  readonly hasContradiction: boolean;
  readonly holders: readonly InventoryTurnoverHolderDto[];
};

/** The turnover statement of a period. Quantities never sum across cards: `totals` has money. */
export type InventoryTurnoverDto = {
  readonly items: readonly InventoryTurnoverItemDto[];
  readonly totals: {
    readonly positionCount: number;
    readonly openingValueMinor: number;
    readonly receivedValueMinor: number;
    readonly issuedValueMinor: number;
    readonly closingValueMinor: number;
  };
  readonly hasContradiction: boolean;
};

/** The five reference-backed fields of the inventory filter panel. */
export type InventoryFilterDimension = 'BOOK' | 'CATEGORY' | 'SOURCE' | 'LOCATION' | 'PERSON';

/** `referenceId: null` — «Не зазначено» / «Не закріплено»; only values with cards are sent. */
export type InventoryFilterOptionDto = {
  readonly referenceId: string | null;
  readonly cardCount: number;
};

/** How many cards each occurring value of each field would leave in the current selection, that
 * field's own filter excluded (and, for `BOOK`, `sheet` too — decision 36). A value with no card
 * is left out: the renderer treats a reference absent here as absent from the selection. */
export type InventoryFilterOptionsDto = Readonly<
  Record<InventoryFilterDimension, readonly InventoryFilterOptionDto[]>
>;

const inventoryDocumentLinkRequestSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  documentId: identifierSchema,
});
export type InventoryDocumentLinkRequest = z.infer<typeof inventoryDocumentLinkRequestSchema>;

const serviceStateFilterSchema = z.enum(['STORED', 'PARTIAL', 'IN_SERVICE']);

/** Columns of the catalog list that can order it. `QUANTITY` and `VALUE` order by the card's
 * total, not by a holder's share. */
const inventorySortKeySchema = z.enum([
  'NAME',
  'NUMBER',
  'BOOK',
  'QUANTITY',
  'UNIT_PRICE',
  'VALUE',
]);

const inventorySearchRequestSchema = z.strictObject({
  query: z.string(),
  // The same limit as in `operationAvailableBalancesRequestSchema`: the operation wizard resolves
  // the labels of all its rows with one batch lookup by identifiers.
  ids: z.array(identifierSchema).max(200).optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
  bookId: identifierSchema.nullable().optional(),
  categoryId: identifierSchema.nullable().optional(),
  sourceId: identifierSchema.nullable().optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.nullable().optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  serviceState: serviceStateFilterSchema.optional(),
  positiveBalanceOnly: z.literal(true).optional(),
  balanceServiceState: z.enum(['STORED', 'IN_SERVICE']).optional(),
  // Absent — by nomenclature number.
  sort: z
    .strictObject({ key: inventorySortKeySchema, direction: z.enum(['ASC', 'DESC']) })
    .optional(),
});

const inventoryExportListRequestSchema = z.strictObject({
  query: z.string(),
  bookId: identifierSchema.nullable().optional(),
  categoryId: identifierSchema.nullable().optional(),
  sourceId: identifierSchema.nullable().optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.nullable().optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  serviceState: serviceStateFilterSchema.optional(),
  positiveBalanceOnly: z.literal(true).optional(),
  balanceServiceState: z.enum(['STORED', 'IN_SERVICE']).optional(),
  holderScope: z.enum(['HOLDER', 'TOTAL']),
});

const asOfDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A real calendar date and "not after today" are application rules: main answers them with
// `AS_OF_DATE_INVALID` / `AS_OF_DATE_IN_FUTURE`; the schema only fixes the wire format.
const inventoryAsOfSearchRequestSchema = inventorySearchRequestSchema.extend({
  asOf: asOfDateSchema,
});
const inventoryAsOfExportRequestSchema = inventoryExportListRequestSchema.extend({
  asOf: asOfDateSchema,
});

const turnoverDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A real calendar date, start <= end and "not after today" are application rules: main answers
// them with `TURNOVER_PERIOD_*`; the schema only fixes the wire format. No service-state filter:
// a period has no single service state.
const inventoryTurnoverRequestSchema = z.strictObject({
  query: z.string(),
  bookId: identifierSchema.optional(),
  categoryId: identifierSchema.optional(),
  sourceId: identifierSchema.optional(),
  sheet: z.string().optional(),
  locationId: identifierSchema.optional(),
  personId: identifierSchema.optional(),
  documentId: identifierSchema.optional(),
  state: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional(),
  from: turnoverDateSchema,
  to: turnoverDateSchema,
});

// The list's own filters, without the page bounds, the point-lookup `ids` filter, the sort order
// or `holderScope`: `InventoryQueries.filterOptions` narrows by the same selection the list reads.
const inventoryFilterOptionsRequestSchema = inventoryExportListRequestSchema.omit({
  holderScope: true,
});
const inventoryFilterOptionsAsOfRequestSchema = inventoryFilterOptionsRequestSchema.extend({
  asOf: asOfDateSchema,
});

const inventoryOpenExportRequestSchema = z.strictObject({
  filePath: z.string().min(1),
});

const inventoryDetailsRequestSchema = z.strictObject({
  nomenclatureNumber: z.string(),
  inventoryNumber: z.string().nullable(),
  name: z.string(),
  unit: z.string(),
  unitPriceMinor: z.number().int().nonnegative().refine(Number.isSafeInteger),
  bookId: identifierSchema.nullable(),
  sheet: optionalTextSchema,
});

const inventoryCreateRequestSchema = inventoryDetailsRequestSchema.extend({
  categoryId: identifierSchema.nullable(),
  sourceId: identifierSchema.nullable(),
  attachedDocumentId: identifierSchema.nullable(),
});

const inventoryUpdateDetailsRequestSchema = inventoryDetailsRequestSchema.extend({
  categoryId: identifierSchema.nullable(),
  sourceId: identifierSchema.nullable(),
});

const inventoryUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: inventoryUpdateDetailsRequestSchema,
});

const inventoryGetSharesRequestSchema = z.strictObject({
  inventoryItemIds: z
    .array(identifierSchema)
    .min(1)
    .max(200)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Ідентифікатори майна мають бути унікальними',
    ),
});

export type InventorySearchRequest = z.infer<typeof inventorySearchRequestSchema>;
export type InventoryExportListRequest = z.infer<typeof inventoryExportListRequestSchema>;
export type InventoryAsOfSearchRequest = z.infer<typeof inventoryAsOfSearchRequestSchema>;
export type InventoryAsOfExportRequest = z.infer<typeof inventoryAsOfExportRequestSchema>;
export type InventoryTurnoverRequest = z.infer<typeof inventoryTurnoverRequestSchema>;
export type InventoryFilterOptionsRequest = z.infer<typeof inventoryFilterOptionsRequestSchema>;
export type InventoryFilterOptionsAsOfRequest = z.infer<
  typeof inventoryFilterOptionsAsOfRequestSchema
>;
export type InventoryOpenExportRequest = z.infer<typeof inventoryOpenExportRequestSchema>;
export type InventoryCreateRequest = z.infer<typeof inventoryCreateRequestSchema>;
export type InventoryUpdateRequest = z.infer<typeof inventoryUpdateRequestSchema>;
export type InventorySortKey = z.infer<typeof inventorySortKeySchema>;
export type InventoryServiceStateFilter = z.infer<typeof serviceStateFilterSchema>;

/** The `inventory` namespace of `AccountingApi`. */
export const inventoryChannels = {
  attachDocument: defineChannel<void>()({
    name: 'accounting:inventory:attach-document',
    request: inventoryDocumentLinkRequestSchema,
  }),
  detachDocument: defineChannel<void>()({
    name: 'accounting:inventory:detach-document',
    request: inventoryDocumentLinkRequestSchema,
  }),
  search: defineChannel<PageDto<InventorySummaryDto>>()({
    name: 'accounting:inventory:search',
    request: inventorySearchRequestSchema,
  }),
  getCard: defineChannel<InventoryCardDto | null>()({
    name: 'accounting:inventory:get-card',
    request: identifierRequestSchema,
  }),
  getShares: defineChannel<readonly InventoryShareDto[]>()({
    name: 'accounting:inventory:get-shares',
    request: inventoryGetSharesRequestSchema,
  }),
  create: defineChannel<InventorySummaryDto>()({
    name: 'accounting:inventory:create',
    request: inventoryCreateRequestSchema,
  }),
  update: defineChannel<InventorySummaryDto>()({
    name: 'accounting:inventory:update',
    request: inventoryUpdateRequestSchema,
  }),
  usage: defineChannel<InventoryUsageDto>()({
    name: 'accounting:inventory:usage',
    request: identifierRequestSchema,
  }),
  delete: defineChannel<void>()({
    name: 'accounting:inventory:delete',
    request: identifierRequestSchema,
  }),
  archive: defineChannel<void>()({
    name: 'accounting:inventory:archive',
    request: identifierRequestSchema,
  }),
  exportList: defineChannel<InventoryExportOutcomeDto>()({
    name: 'accounting:inventory:export-list',
    request: inventoryExportListRequestSchema,
  }),
  filterOptions: defineChannel<InventoryFilterOptionsDto>()({
    name: 'accounting:inventory:filter-options',
    request: inventoryFilterOptionsRequestSchema,
  }),
  searchAsOf: defineChannel<InventoryAsOfPageDto>()({
    name: 'accounting:inventory:search-as-of',
    request: inventoryAsOfSearchRequestSchema,
  }),
  exportAsOf: defineChannel<InventoryExportOutcomeDto>()({
    name: 'accounting:inventory:export-as-of',
    request: inventoryAsOfExportRequestSchema,
  }),
  filterOptionsAsOf: defineChannel<InventoryFilterOptionsDto>()({
    name: 'accounting:inventory:filter-options-as-of',
    request: inventoryFilterOptionsAsOfRequestSchema,
  }),
  searchTurnover: defineChannel<InventoryTurnoverDto>()({
    name: 'accounting:inventory:search-turnover',
    request: inventoryTurnoverRequestSchema,
  }),
  exportTurnover: defineChannel<InventoryExportOutcomeDto>()({
    name: 'accounting:inventory:export-turnover',
    request: inventoryTurnoverRequestSchema,
  }),
  filterOptionsTurnover: defineChannel<InventoryFilterOptionsDto>()({
    name: 'accounting:inventory:filter-options-turnover',
    request: inventoryTurnoverRequestSchema,
  }),
  openExport: defineChannel<InventoryExportOpenOutcomeDto>()({
    name: 'accounting:inventory:open-export',
    request: inventoryOpenExportRequestSchema,
  }),
} as const;
