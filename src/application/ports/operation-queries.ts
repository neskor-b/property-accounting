import type { MovementPrimitive } from '../../domain/movement';
import type { OperationState } from '../../domain/operations';
import type { Page } from './catalog-repositories';

/** Three-valued state: the journal is the only place where a draft is visible (§8.3). */
export type OperationStateFilter = 'DRAFT' | 'POSTED' | 'ALL';

export type OperationJournalQuery = {
  readonly operationTypeId?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly state?: OperationStateFilter;
  readonly editedOnly?: boolean;
  readonly limit?: number;
  readonly offset?: number;
};

/**
 * A journal row. It deliberately carries no inventory rows (decision 43): §8 forbids
 * a link inside a row that is itself a link to the operation card.
 */
export type OperationJournalRowDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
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

/**
 * A card row. The identifier next to the name is a §8 requirement: every mention of inventory
 * is a link. Balances are current, by the combination "number + place + person";
 * `null` where this side has no such primitive (docs/rules/backend.md §5).
 * For a posted operation the impact is a historical snapshot in the actual order of
 * `posted_at`: "before" is a fold of the preceding posted movements, "after" is that fold together with
 * this operation. For a draft, "before" is the current projection and "after" is the
 * posting forecast (§4.6).
 */
export type OperationQuantityImpactDto = {
  readonly beforeMilli: number;
  readonly changeMilli: number;
  readonly afterMilli: number;
};

export type OperationCardLineDto = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly quantityMilli: number;
  /** Start of the source share as the operation row carries it; `null` — in storage. The draft
   * edit form opens with the same share. */
  readonly serviceOperationId: string | null;
  /** Start date of the party share; `null` — the share is in storage or there is no party. */
  readonly sourceServedSince: string | null;
  readonly destinationServedSince: string | null;
  readonly sourceBalanceMilli: number | null;
  readonly destinationBalanceMilli: number | null;
  readonly sourceQuantityImpact: OperationQuantityImpactDto | null;
  readonly destinationQuantityImpact: OperationQuantityImpactDto | null;
};

export type OperationCardDto = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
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

/** The holder for whom availability is computed: the same triple as in the projection. */
export type AvailableBalanceQuery = {
  readonly inventoryItemIds: readonly string[];
  readonly locationId: string;
  readonly personId: string | null;
};

/**
 * One row per positive holder share. There is no row where the share balance is
 * zero: "no row" and zero are the same accounting state. Order: number,
 * `servedSince` (`null` — in storage — first).
 */
export type AvailableBalanceDto = {
  readonly inventoryItemId: string;
  readonly serviceOperationId: string | null;
  readonly servedSince: string | null;
  readonly quantityMilli: number;
};

/** The place that narrows the choice of the person on the disposal side. */
export type SourcePeopleQuery = { readonly locationId: string };

/** Read-only. The writing side is `OperationRepository`, and the two are not mixed. */
export interface OperationQueryRepository {
  list(query: OperationJournalQuery): Promise<Page<OperationJournalRowDto>>;
  getCard(operationId: string): Promise<OperationCardDto | null>;
  availableBalances(query: AvailableBalanceQuery): Promise<readonly AvailableBalanceDto[]>;
  /** Persons with a positive balance in the place, by ascending identifier; balances without a person are not counted. */
  sourcePeople(query: SourcePeopleQuery): Promise<readonly string[]>;
}
