import type {
  InventoryTurnoverFiguresDto,
  InventoryTurnoverHolderDto,
  InventoryTurnoverItemDto,
} from '../../../shared/inventory/contract';

/**
 * One row of the on-screen statement tree: a card, with its holders as children when it stands
 * on more than one, or a holder under such a card. A card on a single holder is a leaf that names
 * that holder itself.
 */
export type TurnoverTreeRow = {
  readonly key: string;
  readonly kind: 'CARD' | 'HOLDER';
  /** The card the row belongs to; a card row's name opens it. */
  readonly inventoryItemId: string;
  /** The card's name, or the holder's place. */
  readonly label: string;
  readonly nomenclatureNumber: string;
  readonly unit: string;
  /** The holder's person, or the whole holder («Склад · Бачурний») of a single-holder card. */
  readonly holderLabel: string | null;
  readonly figures: InventoryTurnoverFiguresDto;
  readonly hasContradiction: boolean;
  readonly children?: TurnoverTreeRow[];
};

const unassignedPersonLabel = 'Не закріплено';

function personLabel(holder: InventoryTurnoverHolderDto): string {
  return holder.personName ?? unassignedPersonLabel;
}

/** The statement as the tree the screen shows: one row per card, holders below a card on several. */
export function turnoverTreeRows(items: readonly InventoryTurnoverItemDto[]): TurnoverTreeRow[] {
  return items.map((item): TurnoverTreeRow => {
    const card = {
      key: item.inventoryItemId,
      kind: 'CARD' as const,
      inventoryItemId: item.inventoryItemId,
      label: item.name,
      nomenclatureNumber: item.nomenclatureNumber,
      unit: item.unit,
      figures: item.figures,
      hasContradiction: item.hasContradiction,
    };
    const [only] = item.holders;
    if (item.holders.length === 1 && only !== undefined) {
      return {
        ...card,
        holderLabel: `${only.locationName} · ${personLabel(only)}`,
        figures: only,
      };
    }
    return {
      ...card,
      holderLabel: null,
      children: item.holders.map((holder): TurnoverTreeRow => ({
        key: `${item.inventoryItemId}:${holder.locationId}:${holder.personId ?? ''}`,
        kind: 'HOLDER',
        inventoryItemId: item.inventoryItemId,
        label: holder.locationName,
        nomenclatureNumber: item.nomenclatureNumber,
        unit: item.unit,
        holderLabel: personLabel(holder),
        figures: holder,
        hasContradiction: holder.hasContradiction,
      })),
    };
  });
}
