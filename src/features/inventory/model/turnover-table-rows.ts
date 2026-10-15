import type {
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../../shared/inventory/contract';

/** One line of the on-screen statement: a card standing on one holder, a card's subtotal with its
 * holders listed below, or one of those holders. */
export type TurnoverTableRow = {
  readonly key: string;
  readonly kind: 'CARD' | 'CARD_TOTAL' | 'HOLDER';
  readonly inventoryNumber: string;
  readonly name: string;
  readonly unit: string;
  readonly locationName: string;
  readonly personName: string;
  readonly figures: InventoryTurnoverFiguresDto;
  readonly hasContradiction: boolean;
};

const unassignedPersonLabel = 'Не закріплено';

function holderLabels(holder: InventoryTurnoverHolderDto) {
  return {
    locationName: holder.locationName,
    personName: holder.personName ?? unassignedPersonLabel,
  };
}

/** Flattens the statement the way the file lays it out: one row for a single holder, otherwise a
 * subtotal row and a row per holder. */
export function turnoverTableRows(items: readonly InventoryTurnoverItemDto[]): TurnoverTableRow[] {
  return items.flatMap((item): TurnoverTableRow[] => {
    const card = { inventoryNumber: item.inventoryNumber, name: item.name, unit: item.unit };
    const [only] = item.holders;
    if (item.holders.length === 1 && only !== undefined) {
      return [
        {
          key: item.inventoryItemId,
          kind: 'CARD',
          ...card,
          ...holderLabels(only),
          figures: only,
          hasContradiction: only.hasContradiction,
        },
      ];
    }
    return [
      {
        key: item.inventoryItemId,
        kind: 'CARD_TOTAL',
        ...card,
        locationName: '',
        personName: '',
        figures: item.figures,
        hasContradiction: item.hasContradiction,
      },
      ...item.holders.map((holder): TurnoverTableRow => ({
        key: `${item.inventoryItemId}:${holder.locationId}:${holder.personId ?? ''}`,
        kind: 'HOLDER',
        inventoryNumber: '',
        name: '',
        unit: item.unit,
        ...holderLabels(holder),
        figures: holder,
        hasContradiction: holder.hasContradiction,
      })),
    ];
  });
}
