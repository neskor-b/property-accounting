import type { BalanceDelta, Holder } from './inventory';
import type { OperationLine, PostedMovement } from './operations';
import { validateQuantityMilli, type QuantityError } from './quantity';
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
        | 'DESTINATION_REQUIRED'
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
    message: 'Для операції потрібно вказати, звідки вибуває майно',
  }),
  destinationRequired: (): DomainError => ({
    code: 'DESTINATION_REQUIRED',
    message: 'Для операції потрібно вказати, куди надходить майно',
  }),
  sameEndpoint: (): DomainError => ({
    code: 'SAME_ENDPOINT',
    message: 'Початкова й кінцева сторони руху мають відрізнятися',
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
    const quantityValidation = validateQuantityMilli(line.quantityMilli);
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

function creditDeltas(
  lines: OperationLine[],
  destination: Holder,
): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: destination,
    quantityDeltaMilli: line.quantityMilli,
  }));
}

function debitDeltas(lines: OperationLine[], source: Holder): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: source,
    quantityDeltaMilli: -line.quantityMilli,
  }));
}

/**
 * Computes the balance effect of a movement that is being posted. Drafts never
 * reach this function: whether to apply an effect is the use case's decision.
 */
export function calculateDeltas(
  movement: PostedMovement,
): Result<BalanceDelta[], DomainError> {
  if (!isValidCalendarDate(movement.operationDate)) {
    return err(accountingErrors.operationDateInvalid());
  }

  const lineValidation = validateLines(movement.lines);
  if (!lineValidation.ok) {
    return lineValidation;
  }

  switch (movement.primitive) {
    case 'INCOMING':
      if (!movement.destination) {
        return err(accountingErrors.destinationRequired());
      }
      return ok(creditDeltas(movement.lines, movement.destination));

    case 'OUTGOING':
      if (!movement.source) {
        return err(accountingErrors.sourceRequired());
      }
      return ok(debitDeltas(movement.lines, movement.source));

    case 'TRANSFER':
      if (!movement.source) {
        return err(accountingErrors.sourceRequired());
      }
      if (!movement.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (holdersAreEqual(movement.source, movement.destination)) {
        return err(accountingErrors.sameEndpoint());
      }
      return ok([
        ...debitDeltas(movement.lines, movement.source),
        ...creditDeltas(movement.lines, movement.destination),
      ]);
  }
}
