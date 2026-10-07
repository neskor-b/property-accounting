import type { AvailableBalanceDto } from '../../../shared/contracts';
import type { MovementPrimitive } from '../../../shared/schemas';
import { changesServiceState, hasDestinationFields, takesFromSource } from './mechanism-sides';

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

/** One operation line as the preview reads it. */
export type PostingLine = {
  readonly lineIndex: number;
  readonly inventoryItemId: string;
  /** Запуск частки джерела, як його поїде в запиті (`lineLaunch`). */
  readonly launch: string | null;
  readonly label: string;
  readonly quantityMilli: number;
};

/** Доступність ключується часткою — парою (номер, запуск), а не самим номером. */
function shareQuantity(
  balances: readonly AvailableBalanceDto[],
  inventoryItemId: string,
  launch: string | null,
): number {
  return (
    balances.find(
      (balance) =>
        balance.inventoryItemId === inventoryItemId && balance.serviceOperationId === launch,
    )?.quantityMilli ?? 0
  );
}

/**
 * «Після» рахується цілими: поточний залишок частки мінус кількість у джерела, плюс кількість
 * в отримувача. Це єдиний випадок, який трапляється: маршрут редагування відмовляє проведеній
 * операції ще до рендеру форми (`/operations/$operationId/edit`), а чернетка ніколи не впливала
 * на залишки (§6.2) — тому створення й редагування чернетки рахуються однаково.
 *
 * Механізм стану показує обидві частки того самого тримача. Нове введення починається
 * з нуля; повернення додає кількість до наявної частки на зберіганні.
 *
 * Це швидкий зворотний зв'язок, а не правило: авторитетну відмову дає бекенд.
 */
export function postingConsequences(input: {
  readonly primitive: MovementPrimitive;
  readonly lines: readonly PostingLine[];
  readonly sourceBalances: readonly AvailableBalanceDto[];
  readonly destinationBalances: readonly AvailableBalanceDto[];
}): readonly PostingConsequence[] {
  const { primitive, lines, sourceBalances, destinationBalances } = input;
  const includeSource = takesFromSource(primitive);
  const includeDestination = hasDestinationFields(primitive) || changesServiceState(primitive);

  return lines.flatMap((line) => {
    const consequences: PostingConsequence[] = [];
    const shareKey = `${line.lineIndex}:${line.inventoryItemId}:${line.launch ?? ''}`;

    if (includeSource) {
      const availableMilli = shareQuantity(sourceBalances, line.inventoryItemId, line.launch);
      const afterMilli = availableMilli - line.quantityMilli;
      consequences.push({
        key: `${shareKey}:source`,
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
      // Переміщення переносить запуск; надходження кладе на зберігання.
      const destinationLaunch = primitive === 'TRANSFER' ? line.launch : null;
      const availableMilli =
        primitive === 'COMMISSION'
          ? 0
          : shareQuantity(
              primitive === 'DECOMMISSION' ? sourceBalances : destinationBalances,
              line.inventoryItemId,
              destinationLaunch,
            );
      const afterMilli = availableMilli + line.quantityMilli;
      consequences.push({
        key: `${shareKey}:destination`,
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
