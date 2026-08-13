import type { BalanceDelta, Holder } from './inventory';
import type { OperationDraft, OperationLine } from './operations';
import { validateQuantity, type QuantityError } from './quantity';
import { err, ok, type Result } from './result';
import { isValidCalendarDate } from './calendar-date';

export type DomainError =
  | QuantityError
  | {
      readonly code:
        | 'OPERATION_LINES_REQUIRED'
        | 'OPERATION_DATE_INVALID'
        | 'INVENTORY_ITEM_ID_REQUIRED'
        | 'DUPLICATE_INVENTORY_ITEM'
        | 'SOURCE_REQUIRED'
        | 'SOURCE_NOT_ALLOWED'
        | 'DESTINATION_REQUIRED'
        | 'DOCUMENT_NOT_ALLOWED'
        | 'SAME_ENDPOINT';
      readonly message: string;
    };

const accountingErrors = {
  operationDateInvalid: (): DomainError => ({
    code: 'OPERATION_DATE_INVALID',
    message: 'Дата операції має бути календарною датою у форматі YYYY-MM-DD',
  }),
  operationLinesRequired: (): DomainError => ({
    code: 'OPERATION_LINES_REQUIRED',
    message: 'Операція має містити щонайменше один рядок майна',
  }),
  inventoryItemIdRequired: (): DomainError => ({
    code: 'INVENTORY_ITEM_ID_REQUIRED',
    message: 'Інвентарний номер є обов’язковим',
  }),
  duplicateInventoryItem: (): DomainError => ({
    code: 'DUPLICATE_INVENTORY_ITEM',
    message: 'Інвентарний номер не можна дублювати в операції',
  }),
  sourceRequired: (): DomainError => ({
    code: 'SOURCE_REQUIRED',
    message: 'Для операції потрібно вказати джерело',
  }),
  sourceNotAllowed: (): DomainError => ({
    code: 'SOURCE_NOT_ALLOWED',
    message: 'Початковий залишок не може мати джерело',
  }),
  destinationRequired: (): DomainError => ({
    code: 'DESTINATION_REQUIRED',
    message: 'Для операції потрібно вказати отримувача',
  }),
  documentNotAllowed: (): DomainError => ({
    code: 'DOCUMENT_NOT_ALLOWED',
    message: 'Початковий залишок не може мати документ-підставу',
  }),
  sameEndpoint: (): DomainError => ({
    code: 'SAME_ENDPOINT',
    message: 'Джерело й отримувач мають відрізнятися',
  }),
} as const satisfies Record<string, () => DomainError>;

function validateLines(lines: OperationLine[]): Result<void, DomainError> {
  if (lines.length === 0) {
    return err(accountingErrors.operationLinesRequired());
  }

  const encounteredInventoryItemIds = new Set<string>();

  for (const line of lines) {
    if (line.inventoryItemId.trim().length === 0) {
      return err(accountingErrors.inventoryItemIdRequired());
    }
    if (encounteredInventoryItemIds.has(line.inventoryItemId)) {
      return err(accountingErrors.duplicateInventoryItem());
    }
    const quantityValidation = validateQuantity(line.quantity);
    if (!quantityValidation.ok) {
      return quantityValidation;
    }

    encounteredInventoryItemIds.add(line.inventoryItemId);
  }

  return ok(undefined);
}

function holdersAreEqual(source: Holder, destination: Holder): boolean {
  return (
    source.locationId === destination.locationId &&
    source.personId === destination.personId
  );
}

function incomingDeltas(
  lines: OperationLine[],
  destination: Holder,
): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: destination,
    quantityDelta: line.quantity,
  }));
}

function outgoingDeltas(
  lines: OperationLine[],
  source: Holder,
): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: source,
    quantityDelta: -line.quantity,
  }));
}

type TransferDeltaInput = {
  lines: OperationLine[];
  source: Holder;
  destination: Holder;
};

function transferDeltas(input: TransferDeltaInput): BalanceDelta[] {
  return input.lines.flatMap((line) => [
    {
      inventoryItemId: line.inventoryItemId,
      holder: input.source,
      quantityDelta: -line.quantity,
    },
    {
      inventoryItemId: line.inventoryItemId,
      holder: input.destination,
      quantityDelta: line.quantity,
    },
  ]);
}

export function calculateDeltas(
  input: OperationDraft,
): Result<BalanceDelta[], DomainError> {
  if (!isValidCalendarDate(input.operationDate)) {
    return err(accountingErrors.operationDateInvalid());
  }

  const lineValidation = validateLines(input.lines);
  if (!lineValidation.ok) {
    return lineValidation;
  }

  switch (input.kind) {
    case 'OPENING':
      if (input.source) {
        return err(accountingErrors.sourceNotAllowed());
      }
      if (input.documentId !== null) {
        return err(accountingErrors.documentNotAllowed());
      }
      if (!input.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (input.state === 'DRAFT') {
        return ok([]);
      }
      return ok(incomingDeltas(input.lines, input.destination));

    case 'RECEIPT':
      if (!input.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (input.state === 'DRAFT') {
        return ok([]);
      }
      return ok(incomingDeltas(input.lines, input.destination));

    case 'TRANSFER':
      if (!input.source) {
        return err(accountingErrors.sourceRequired());
      }
      if (!input.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (holdersAreEqual(input.source, input.destination)) {
        return err(accountingErrors.sameEndpoint());
      }
      if (input.state === 'DRAFT') {
        return ok([]);
      }
      return ok(
        transferDeltas({
          lines: input.lines,
          source: input.source,
          destination: input.destination,
        }),
      );

    case 'WRITEOFF':
    case 'DISPOSAL':
      if (!input.source) {
        return err(accountingErrors.sourceRequired());
      }
      if (input.state === 'DRAFT') {
        return ok([]);
      }
      return ok(outgoingDeltas(input.lines, input.source));
  }
}
