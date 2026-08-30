import type { AvailableBalanceDto, OperationCardDto } from '../../../shared/contracts';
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
 * кількість у кінцевої. При редагуванні проведеної операції поточний залишок
 * уже містить її власний вплив, тому старий вплив спершу знімається — рівно та
 * сама послідовність, яку §7.2 описує для транзакції.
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
  readonly previous: OperationCardDto | null;
}): readonly PostingConsequence[] {
  const { primitive, lines, sourceBalances, destinationBalances, previous } = input;
  const includeSource = hasSource(primitive);
  const includeDestination = hasDestination(primitive);

  return lines.flatMap((line) => {
    const consequences: PostingConsequence[] = [];
    // Старий вплив знімається за майном і боком, без звірки тримача: сигнатура
    // не несе особи чи місця форми (`sourceBalances`/`destinationBalances` —
    // лише пара «майно, кількість», а `lines` не має ідентифікатора тримача),
    // тож перевірити «користувач змінив отримувача, лишивши примітив» нічим.
    // Якщо це сталося, число тут звіряється зі старою кількістю на НОВОМУ
    // тримачі, який її насправді ніколи не мав, — прев'ю може відхилитися рівно
    // на кількість одного рядка. Це прийнятно: розділ §9 описує цей перегляд як
    // швидкий зворотний зв'язок, а не правило, і збереження завжди перевіряє
    // бекенд.
    // Чернетка ніколи не впливала на залишки (§6.2), хоч її рядки несуть ті самі
    // `sourceBalanceMilli`/`destinationBalanceMilli`, що й проведена операція —
    // адаптер заповнює їх однаково, орієнтуючись лише на місце, а не на стан.
    // Тому старий вплив знімається лише для проведеної `previous`; чернетка
    // поводиться так само, як `previous === null`.
    const previousLine =
      previous !== null && previous.state === 'POSTED'
        ? previous.lines.find((candidate) => candidate.inventoryItemId === line.inventoryItemId)
        : undefined;

    if (includeSource) {
      const availableMilli = availableFor(sourceBalances, line.inventoryItemId);
      const oldEffectMilli =
        previousLine !== undefined && previousLine.sourceBalanceMilli !== null
          ? previousLine.quantityMilli
          : 0;
      const afterMilli = availableMilli + oldEffectMilli - line.quantityMilli;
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
      const oldEffectMilli =
        previousLine !== undefined && previousLine.destinationBalanceMilli !== null
          ? previousLine.quantityMilli
          : 0;
      const afterMilli = availableMilli - oldEffectMilli + line.quantityMilli;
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
