import type { Holder } from './inventory';

export type OperationKind =
  | 'OPENING'
  | 'RECEIPT'
  | 'TRANSFER'
  | 'WRITEOFF'
  | 'DISPOSAL';

export type OperationState = 'DRAFT' | 'POSTED';

export type OperationLine = {
  inventoryItemId: string;
  quantity: number;
};

export type OperationDraft = {
  kind: OperationKind;
  state: OperationState;
  operationDate: string;
  note: string | null;
  documentId: string | null;
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};
