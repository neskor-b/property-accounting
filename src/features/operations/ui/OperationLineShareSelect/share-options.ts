import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import type { SearchSelectEntry } from '../../../../renderer/lib/components';
import { formatInventoryItemLabel } from '../../../inventory';
import type { HolderShareGroup } from '../../api/operation-api';
import { formatShareOption, formatShareState } from '../../lib/format-share';
import { eligibleShares, lineLaunch, UNSELECTED_SHARE } from '../../model/mechanism-sides';

// Значення поля — частка цілком: номер і запуск (`''` — на зберіганні). Те саме поєднання,
// яким схема форми ловить двічі додану частку.
export function shareValue(inventoryItemId: string, serviceOperationId: string): string {
  return `${inventoryItemId}:${serviceOperationId}`;
}

export function parseShareValue(value: string): {
  readonly inventoryItemId: string;
  readonly serviceOperationId: string;
} {
  const separator = value.indexOf(':');
  return separator === -1
    ? { inventoryItemId: value, serviceOperationId: '' }
    : { inventoryItemId: value.slice(0, separator), serviceOperationId: value.slice(separator + 1) };
}

/**
 * Запуск, який показує поле. «Частку ще не обрано» лишається собою для будь-якого механізму:
 * `lineLaunch` зводить введення до частки на зберіганні, і без цього рядок із дії над особою
 * виглядав би обраним, а схема відхиляла б його як необраний.
 */
export function lineShareLaunch(
  primitive: MovementPrimitive | null,
  serviceOperationId: string,
): string {
  return serviceOperationId === UNSELECTED_SHARE
    ? UNSELECTED_SHARE
    : (lineLaunch(primitive, serviceOperationId) ?? '');
}

const noEligibleShareLabel: Partial<Record<MovementPrimitive, string>> = {
  COMMISSION: 'немає на зберіганні',
  DECOMMISSION: 'немає в експлуатації',
};

const takenSuffix = ' · уже в операції';

/** На зберіганні першою, далі введення від найдавнішого — порядок, у якому їх шукають очима. */
function byState(left: AvailableBalanceDto, right: AvailableBalanceDto): number {
  if (left.servedSince === right.servedSince) {
    return (left.serviceOperationId ?? '').localeCompare(right.serviceOperationId ?? '');
  }
  if (left.servedSince === null) return -1;
  if (right.servedSince === null) return 1;
  return left.servedSince.localeCompare(right.servedSince);
}

/** Кілька введень за одну дату відрізняються порядковим записом серед введень цієї дати. */
function sameDateOrdinal(
  share: AvailableBalanceDto,
  shares: readonly AvailableBalanceDto[],
): string {
  if (share.servedSince === null) return '';
  const sameDate = shares.filter((candidate) => candidate.servedSince === share.servedSince);
  if (sameDate.length < 2) return '';
  const position = sameDate.findIndex(
    (candidate) => candidate.serviceOperationId === share.serviceOperationId,
  );
  return ` · запис ${position + 1} з ${sameDate.length}`;
}

/** Підпис закритого поля: картка й стан частки, бо сам стан без картки нічого не називає. */
export function selectedShareLabel(
  summary: InventorySummaryDto,
  share: AvailableBalanceDto,
  shares: readonly AvailableBalanceDto[],
): string {
  return `${formatInventoryItemLabel(summary)} · ${formatShareState(share.servedSince)}${sameDateOrdinal(share, shares)}`;
}

export function sortedEligibleShares(
  primitive: MovementPrimitive | null,
  shares: readonly AvailableBalanceDto[],
): readonly AvailableBalanceDto[] {
  return [...eligibleShares(primitive, shares)].sort(byState);
}

/**
 * Один запис поля: картка з єдиною часткою на зберіганні — звичайний варіант, як для майна без
 * експлуатації; інакше — група з карткою в заголовку й варіантом на кожну придатну частку.
 * Картка без придатної частки лишається видимою з поясненням, а не зникає зі сторінки.
 */
export function shareEntry(
  group: HolderShareGroup,
  context: {
    readonly primitive: MovementPrimitive | null;
    readonly takenValues: ReadonlySet<string>;
  },
): SearchSelectEntry {
  const { summary } = group;
  const cardLabel = formatInventoryItemLabel(summary);
  const shares = sortedEligibleShares(context.primitive, group.shares);

  if (shares.length === 0) {
    return {
      key: summary.id,
      label: cardLabel,
      options: [
        {
          value: shareValue(summary.id, 'none'),
          label:
            (context.primitive === null ? undefined : noEligibleShareLabel[context.primitive]) ??
            'немає залишку',
          disabled: true,
        },
      ],
    };
  }

  const soleShare = shares.length === 1 ? shares[0] : undefined;
  if (soleShare !== undefined && soleShare.serviceOperationId === null) {
    const value = shareValue(summary.id, '');
    const taken = context.takenValues.has(value);
    return { value, label: taken ? `${cardLabel}${takenSuffix}` : cardLabel, disabled: taken };
  }

  return {
    key: summary.id,
    label: cardLabel,
    options: shares.map((share) => {
      const value = shareValue(summary.id, share.serviceOperationId ?? '');
      const taken = context.takenValues.has(value);
      const label = `${formatShareOption(share, summary.unit)}${sameDateOrdinal(share, shares)}`;
      return {
        value,
        label: taken ? `${label}${takenSuffix}` : label,
        selectedLabel: selectedShareLabel(summary, share, shares),
        disabled: taken,
      };
    }),
  };
}
