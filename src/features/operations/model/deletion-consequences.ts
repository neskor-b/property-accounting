import type { OperationCardDto } from '../../../shared/contracts';

export type BalanceConsequence = {
  readonly key: string;
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly inventoryName: string;
  readonly unit: string;
  readonly holder: 'SOURCE' | 'DESTINATION';
  readonly holderName: string;
  readonly currentMilli: number;
  readonly afterMilli: number;
};

/** Місце й особа не мають власного екрана (§8), тому лишаються текстом. */
export function holderLabel(
  locationName: string | null,
  personName: string | null,
): string {
  if (locationName === null) {
    return '—';
  }
  return personName === null ? locationName : `${locationName} (${personName})`;
}

/**
 * §7.3: видалення проведеної операції прибирає її вплив на залишки. Вплив —
 * рівно зворотний до примітиву: НАДХОДЖЕННЯ додало отримувачу, тож видалення
 * віднімає; ВИБУТТЯ зняло з джерела, тож видалення повертає; ПЕРЕМІЩЕННЯ
 * зробило і те, і те. Бік, якого примітив не має, приходить у DTO як `null`,
 * тому вибір боків не потребує окремої гілки на кожен примітив.
 *
 * Арифметика цілочислена й повторює доменне правило заради швидкого зворотного
 * зв'язку (CLAUDE.md). Авторитетну перевірку від'ємного залишку виконує бекенд,
 * і від'ємний результат тут навмисно не ховається: саме він пояснює майбутню
 * відмову наперед, замість показати її після натискання.
 *
 * Чернетка не впливає на залишки (§6.2), тож наслідків не має взагалі.
 */
export function deletionConsequences(
  card: OperationCardDto,
): readonly BalanceConsequence[] {
  if (card.state !== 'POSTED') {
    return [];
  }

  const sourceName = holderLabel(card.sourceLocationName, card.sourcePersonName);
  const destinationName = holderLabel(
    card.destinationLocationName,
    card.destinationPersonName,
  );

  return card.lines.flatMap((line) => {
    const consequences: BalanceConsequence[] = [];
    const shared = {
      inventoryItemId: line.inventoryItemId,
      inventoryNumber: line.inventoryNumber,
      inventoryName: line.inventoryName,
      unit: line.unit,
    };

    if (line.sourceBalanceMilli !== null) {
      consequences.push({
        ...shared,
        key: `${line.inventoryItemId}:source`,
        holder: 'SOURCE',
        holderName: sourceName,
        currentMilli: line.sourceBalanceMilli,
        afterMilli: line.sourceBalanceMilli + line.quantityMilli,
      });
    }

    if (line.destinationBalanceMilli !== null) {
      consequences.push({
        ...shared,
        key: `${line.inventoryItemId}:destination`,
        holder: 'DESTINATION',
        holderName: destinationName,
        currentMilli: line.destinationBalanceMilli,
        afterMilli: line.destinationBalanceMilli - line.quantityMilli,
      });
    }

    return consequences;
  });
}
