import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';

export type PostingConsequence = {
  readonly key: string;
  readonly lineIndex: number;
  readonly inventoryItemId: string;
  readonly label: string;
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly availableMilli: number;
  readonly requestedMilli: number;
  readonly afterMilli: number;
  readonly isNegative: boolean;
};

function hasSource(primitive: MovementPrimitive): boolean {
  return primitive === 'TRANSFER' || primitive === 'OUTGOING';
}

function hasDestination(primitive: MovementPrimitive): boolean {
  return primitive === 'INCOMING' || primitive === 'TRANSFER';
}

function availableFor(balances: readonly AvailableBalanceDto[], inventoryItemId: string): number {
  return balances.find((balance) => balance.inventoryItemId === inventoryItemId)?.quantityMilli ?? 0;
}

/**
 * «Після» рахується цілими: поточний залишок мінус кількість у початкової сторони, плюс
 * кількість у кінцевої. Це єдиний випадок, який трапляється: маршрут редагування відмовляє
 * проведеній операції ще до рендеру форми (`/operations/$operationId/edit`), а чернетка
 * ніколи не впливала на залишки (§6.2) — тому створення й редагування чернетки рахуються
 * однаково, без «зняття старого впливу».
 *
 * Це швидкий зворотний зв'язок, а не правило: авторитетну відмову дає бекенд.
 */
export function postingConsequences(input: {
  readonly primitive: MovementPrimitive;
  readonly lines: readonly {
    lineIndex: number;
    inventoryItemId: string;
    label: string;
    quantityMilli: number;
  }[];
  readonly sourceBalances: readonly AvailableBalanceDto[];
  readonly destinationBalances: readonly AvailableBalanceDto[];
}): readonly PostingConsequence[] {
  const { primitive, lines, sourceBalances, destinationBalances } = input;
  const includeSource = hasSource(primitive);
  const includeDestination = hasDestination(primitive);

  return lines.flatMap((line) => {
    const consequences: PostingConsequence[] = [];

    if (includeSource) {
      const availableMilli = availableFor(sourceBalances, line.inventoryItemId);
      const afterMilli = availableMilli - line.quantityMilli;
      consequences.push({
        key: `${line.lineIndex}:${line.inventoryItemId}:source`,
        lineIndex: line.lineIndex,
        inventoryItemId: line.inventoryItemId,
        label: line.label,
        holder: 'SOURCE',
        availableMilli,
        requestedMilli: line.quantityMilli,
        afterMilli,
        isNegative: afterMilli < 0,
      });
    }

    if (includeDestination) {
      const availableMilli = availableFor(destinationBalances, line.inventoryItemId);
      const afterMilli = availableMilli + line.quantityMilli;
      consequences.push({
        key: `${line.lineIndex}:${line.inventoryItemId}:destination`,
        lineIndex: line.lineIndex,
        inventoryItemId: line.inventoryItemId,
        label: line.label,
        holder: 'DESTINATION',
        availableMilli,
        requestedMilli: line.quantityMilli,
        afterMilli,
        isNegative: afterMilli < 0,
      });
    }

    return consequences;
  });
}
