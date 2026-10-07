import type { BalanceDelta, Holder } from './inventory';
import type { MovementPrimitive } from './movement';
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
        | 'SERVICE_DATE_INVALID'
        | 'INVENTORY_ITEM_ID_REQUIRED'
        | 'DUPLICATE_SHARE'
        | 'SHARE_NOT_IN_STORAGE'
        | 'SHARE_NOT_IN_SERVICE'
        | 'HOLDER_MISMATCH'
        | 'SOURCE_REQUIRED'
        | 'DESTINATION_REQUIRED'
        | 'SAME_ENDPOINT';
      readonly message: string;
    };

const accountingErrors = {
  serviceDateInvalid: (): DomainError => ({
    code: 'SERVICE_DATE_INVALID',
    message: 'Дата частки має бути календарною датою у форматі YYYY-MM-DD або порожньою для зберігання',
  }),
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
  duplicateShare: (): DomainError => ({
    code: 'DUPLICATE_SHARE',
    message: 'Ця частка вже є в операції',
  }),
  shareNotInStorage: (): DomainError => ({
    code: 'SHARE_NOT_IN_STORAGE',
    message: 'Частка вже в експлуатації',
  }),
  shareNotInService: (): DomainError => ({
    code: 'SHARE_NOT_IN_SERVICE',
    message: 'Частка не в експлуатації',
  }),
  holderMismatch: (): DomainError => ({
    code: 'HOLDER_MISMATCH',
    message: 'Зміна стану майна відбувається в того самого тримача',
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

  const encounteredShares = new Set<string>();

  for (const line of lines) {
    if (line.inventoryItemId.trim().length === 0) {
      return err(accountingErrors.inventoryItemIdRequired());
    }
    if (line.servedSince !== null &&
      (typeof line.servedSince !== 'string' || !isValidCalendarDate(line.servedSince))) {
      return err(accountingErrors.serviceDateInvalid());
    }
    const shareKey = JSON.stringify([
      line.inventoryItemId,
      line.servedSince,
    ]);
    if (encounteredShares.has(shareKey)) {
      return err(accountingErrors.duplicateShare());
    }
    const quantityValidation = validateQuantityMilli(line.quantityMilli);
    if (!quantityValidation.ok) {
      return quantityValidation;
    }

    encounteredShares.add(shareKey);
  }

  return ok(undefined);
}

function holdersAreEqual(source: Holder, destination: Holder): boolean {
  return (
    source.locationId === destination.locationId &&
    source.personId === destination.personId
  );
}

/** The service date the receiving share carries, derived from the mechanism. */
function destinationServiceDate(
  primitive: Exclude<MovementPrimitive, 'OUTGOING'>,
  line: OperationLine,
  operationDate: string,
): string | null {
  switch (primitive) {
    case 'INCOMING':
    case 'DECOMMISSION':
      return null;
    case 'TRANSFER':
      return line.servedSince;
    case 'COMMISSION':
      return operationDate;
  }
}

function creditDeltas(
  movement: PostedMovement,
  primitive: Exclude<MovementPrimitive, 'OUTGOING'>,
  destination: Holder,
): BalanceDelta[] {
  return movement.lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: destination,
    servedSince: destinationServiceDate(
      primitive,
      line,
      movement.operationDate,
    ),
    quantityDeltaMilli: line.quantityMilli,
  }));
}

function debitDeltas(lines: OperationLine[], source: Holder): BalanceDelta[] {
  return lines.map((line) => ({
    inventoryItemId: line.inventoryItemId,
    holder: source,
    servedSince: line.servedSince,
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
      if (movement.lines.some((line) => line.servedSince !== null)) {
        return err(accountingErrors.shareNotInStorage());
      }
      return ok(creditDeltas(movement, 'INCOMING', movement.destination));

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
        ...creditDeltas(movement, 'TRANSFER', movement.destination),
      ]);

    case 'COMMISSION':
    case 'DECOMMISSION': {
      if (!movement.source) {
        return err(accountingErrors.sourceRequired());
      }
      if (!movement.destination) {
        return err(accountingErrors.destinationRequired());
      }
      if (!holdersAreEqual(movement.source, movement.destination)) {
        return err(accountingErrors.holderMismatch());
      }
      const inService = movement.primitive === 'DECOMMISSION';
      for (const line of movement.lines) {
        if (inService && line.servedSince === null) {
          return err(accountingErrors.shareNotInService());
        }
        if (!inService && line.servedSince !== null) {
          return err(accountingErrors.shareNotInStorage());
        }
      }
      return ok([
        ...debitDeltas(movement.lines, movement.source),
        ...creditDeltas(movement, movement.primitive, movement.destination),
      ]);
    }
  }
}
