import type { Holder } from '../inventory/inventory';
import type { MovementPrimitive } from './movement';

export type OperationState = 'DRAFT' | 'POSTED';

/** `servedSince` is the calendar date of the source share; `null` — in storage. */
export type OperationLine = {
  inventoryItemId: string;
  quantityMilli: number;
  servedSince: string | null;
};

/**
 * What the domain needs to compute balance deltas. It carries a primitive, not
 * an operation type id: the domain must not know that types are configurable.
 */
export type PostedMovement = {
  operationId: string;
  primitive: MovementPrimitive;
  operationDate: string;
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};

/**
 * What the user submits and what is persisted, draft or posted. `basisDocumentIds` keeps the
 * order of the request; it holds at most one document of each type (`basis-documents.ts`).
 */
export type OperationDraft = {
  operationTypeId: string;
  state: OperationState;
  operationDate: string;
  note: string | null;
  basisDocumentIds: readonly string[];
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};
