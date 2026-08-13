import type { Holder } from './inventory';

export type OperationKind =
  | 'OPENING'
  | 'RECEIPT'
  | 'TRANSFER'
  | 'WRITEOFF'
  | 'DISPOSAL';

export type OperationLine = {
  inventoryItemId: string;
  quantity: number;
};

export type OperationDraft = {
  kind: OperationKind;
  source: Holder | null;
  destination: Holder | null;
  lines: OperationLine[];
};
