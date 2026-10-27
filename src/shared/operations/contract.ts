import type { MovementPrimitive } from './movement';
import { z } from 'zod';
import { isValidCalendarDate } from '../../domain/calendar-date';
import { defineChannel } from '../ipc/channel';
import { identifierSchema, identifierRequestSchema } from '../ipc/identifier';
import { recordTagsRequestSchema } from '../record-tags/contract';
import type { PageDto } from '../page';

const optionalTextSchema = z.string().nullable();
const pageLimitSchema = z.number().int().positive().max(200).optional();
const pageOffsetSchema = z.number().int().nonnegative().optional();
const holderSchema = z.strictObject({
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});

const operationLineSchema = z.strictObject({
  inventoryItemId: identifierSchema,
  quantityMilli: z.int().positive().max(1_000_000_000_000),
  servedSince: z.string().refine(isValidCalendarDate).nullable(),
});

export type OperationStateDto = 'DRAFT' | 'POSTED';

export type HolderDto = {
  readonly locationId: string;
  readonly personId: string | null;
};

export type OperationLineDto = {
  readonly inventoryItemId: string;
  /** Calendar date of the source share; `null` — the share is in storage. */
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/**
 * What a write returns — post, update, setBasisDocument. This is not a read DTO:
 * rows carry an identifier and a quantity and nothing else, because that is all
 * posting needs. The screen reads `OperationCardDto` (docs/rules/backend.md §5).
 */
export type PostedOperationDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly source: HolderDto | null;
  readonly destination: HolderDto | null;
  readonly lines: readonly OperationLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type OperationStateFilterDto = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalRowDto = {
  readonly sourceServedSinceDates: readonly (string | null)[];
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lineCount: number;
  readonly editedAt: string | null;
  readonly tags: readonly string[];
};

export type OperationQuantityImpactDto = {
  readonly beforeMilli: number;
  readonly changeMilli: number;
  readonly afterMilli: number;
};

export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Calendar date of the source share as the operation row carries it; `null` — in storage. The draft
   * edit form opens with the same share. */
  readonly servedSince: string | null;
  /** Start date of the source and recipient share; `null` — in storage or there is no party. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
  readonly sourceQuantityImpact: OperationQuantityImpactDto | null;
  readonly destinationQuantityImpact: OperationQuantityImpactDto | null;
};

export type AvailableBalanceDto = {
  readonly inventoryItemId: string;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationStateDto;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly documentNumber: string | null;
  readonly documentTypeName: string | null;
  /**
   * Identifiers next to the names — the same rule that gave `inventoryItemId` to the
   * card rows (docs/rules/backend.md §5). They are not needed here for linking:
   * the §7.2 edit form is populated from this card, and a place name does not choose
   * a field value.
   */
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly documentTypeId: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonName: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonName: string | null;
  readonly lines: readonly OperationCardLineDto[];
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly tags: readonly string[];
};

export type BalanceCheckDto = {
  readonly wasConsistent: boolean;
  readonly operationCount: number;
  readonly balanceCount: number;
};
export const operationPostRequestSchema = z.strictObject({
  operationTypeId: identifierSchema,
  state: z.enum(['DRAFT', 'POSTED']),
  operationDate: z.string(),
  note: optionalTextSchema,
  documentId: identifierSchema.nullable(),
  source: holderSchema.nullable(),
  destination: holderSchema.nullable(),
  lines: z.array(operationLineSchema).min(1),
});

export const operationUpdateRequestSchema = z.strictObject({
  id: identifierSchema,
  request: operationPostRequestSchema,
});

export const operationBasisDocumentRequestSchema = z.strictObject({
  operationId: identifierSchema,
  documentId: identifierSchema,
});

// There is deliberately no search string: an operation has no number or name of its own
// to be searched by (§8.3). The state is three-valued — the journal is the only place where
// a draft is visible, so «all» is the default, not «posted».
export const operationJournalRequestSchema = z.strictObject({
  operationTypeId: identifierSchema.optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  state: z.enum(['DRAFT', 'POSTED', 'ALL']).optional(),
  editedOnly: z.boolean().optional(),
  limit: pageLimitSchema,
  offset: pageOffsetSchema,
});

// The limit on the number of numbers is the same page limit as in other reads:
// the wizard shows availability for the rows of one operation, not for the whole catalog.
export const operationAvailableBalancesRequestSchema = z.strictObject({
  inventoryItemIds: z.array(identifierSchema).max(200),
  locationId: identifierSchema,
  personId: identifierSchema.nullable(),
});

export const operationSourcePeopleRequestSchema = z.strictObject({ locationId: identifierSchema });

export type OperationPostRequest = z.infer<typeof operationPostRequestSchema>;
export type OperationUpdateRequest = z.infer<typeof operationUpdateRequestSchema>;
export type OperationBasisDocumentRequest = z.infer<typeof operationBasisDocumentRequestSchema>;
export type OperationJournalRequest = z.infer<typeof operationJournalRequestSchema>;
export type OperationAvailableBalancesRequest = z.infer<
  typeof operationAvailableBalancesRequestSchema
>;
export type OperationSourcePeopleRequest = z.infer<typeof operationSourcePeopleRequestSchema>;

/** The projection health shared by dashboard and integrity reads. */
export type BalanceHealthDto =
  | { readonly status: 'CONSISTENT' }
  | { readonly status: 'MISMATCH' }
  | { readonly status: 'UNREPLAYABLE'; readonly message: string };

/** Validated requests and serializable responses for every operations channel. */
export const operationsChannels = {
  post: defineChannel<PostedOperationDto>()({
    name: 'accounting:operations:post',
    request: operationPostRequestSchema,
  }),
  update: defineChannel<PostedOperationDto>()({
    name: 'accounting:operations:update',
    request: operationUpdateRequestSchema,
  }),
  deleteDraft: defineChannel<void>()({
    name: 'accounting:operations:delete-draft',
    request: identifierRequestSchema,
  }),
  deletePosted: defineChannel<void>()({
    name: 'accounting:operations:delete-posted',
    request: identifierRequestSchema,
  }),
  setBasisDocument: defineChannel<PostedOperationDto>()({
    name: 'accounting:operations:set-basis-document',
    request: operationBasisDocumentRequestSchema,
  }),
  setTags: defineChannel<readonly string[]>()({
    name: 'accounting:operations:set-tags',
    request: recordTagsRequestSchema,
  }),
  list: defineChannel<PageDto<OperationJournalRowDto>>()({
    name: 'accounting:operations:list',
    request: operationJournalRequestSchema,
  }),
  getCard: defineChannel<OperationCardDto | null>()({
    name: 'accounting:operations:get-card',
    request: identifierRequestSchema,
  }),
  availableBalances: defineChannel<readonly AvailableBalanceDto[]>()({
    name: 'accounting:operations:available-balances',
    request: operationAvailableBalancesRequestSchema,
  }),
  sourcePeople: defineChannel<readonly string[]>()({
    name: 'accounting:operations:source-people',
    request: operationSourcePeopleRequestSchema,
  }),
} as const;
