import type { InventoryShareDto, InventorySummaryDto } from '../../../../shared/inventory/contract';
import type { SearchSelectEntry, SearchSelectOption } from '../../../../renderer/lib/components';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import type { InventoryCardShares } from '../../api/inventory-api';
import { formatShareOption, formatShareState } from '../../lib/format-share';
import { formatInventoryItemLabel } from '../../lib/formatInventoryItemLabel';
import {
  inventoryShareChoiceKey,
  inventoryShareChoiceOf,
  type InventoryShareChoice,
} from '../../model/inventory-share-choice';
import { CardOptionContent, SelectedShareContent, ShareOptionContent } from './ShareOptionContent';

/** The label of a closed field: the card and the share state, because the state alone without a card names nothing. */
export function selectedShareLabel(
  summary: InventorySummaryDto,
  share: { readonly servedSince: string | null },
): string {
  return `${formatInventoryItemLabel(summary)} · ${formatShareState(share.servedSince)}`;
}

/** The same for a closed field: the card as text, the state as a label on the right. */
export function selectedShareContent(
  summary: InventorySummaryDto,
  share: { readonly servedSince: string | null },
) {
  return (
    <SelectedShareContent
      cardLabel={formatInventoryItemLabel(summary)}
      state={share.servedSince === null ? 'storage' : 'service'}
      text={formatShareState(share.servedSince)}
    />
  );
}

// A missing person adds nothing: no name is invented for «без особи».
function holderLabel(share: Pick<InventoryShareDto, 'locationName' | 'personName'>): string {
  return share.personName === null
    ? share.locationName
    : `${share.locationName} · ${share.personName}`;
}

function shareOption(card: InventorySummaryDto, share: InventoryShareDto): SearchSelectOption {
  const state = formatShareState(share.servedSince);
  const holder = holderLabel(share);
  const cardLabel = formatInventoryItemLabel(card);
  return {
    value: inventoryShareChoiceKey(inventoryShareChoiceOf(share)),
    label: `${holder} · ${formatShareOption(share, card.unit)}`,
    content: (
      <ShareOptionContent
        state={share.servedSince === null ? 'storage' : 'service'}
        text={`${holder} · ${state}`}
        quantity={formatQuantity(share.quantityMilli, card.unit)}
        note={null}
      />
    ),
    selectedLabel: `${cardLabel} · ${holder} · ${state}`,
    selectedContent: (
      <SelectedShareContent
        cardLabel={`${cardLabel} · ${holder}`}
        state={share.servedSince === null ? 'storage' : 'service'}
        text={state}
      />
    ),
  };
}

/**
 * One card of a page with the shares to choose from: the card heads a group and every share is an
 * option that names its place, person, state, date and quantity. A card with one share is a group
 * of one, so the holder is always visible before the choice.
 */
export function inventoryShareEntry({ card, shares }: InventoryCardShares): SearchSelectEntry {
  const totalMilli = shares.reduce((sum, share) => sum + share.quantityMilli, 0);
  const aside = `${formatUkrainianCount(shares.length, {
    one: 'частка',
    few: 'частки',
    other: 'часток',
  })} · ${formatQuantity(totalMilli, card.unit)}`;
  return {
    key: card.id,
    label: formatInventoryItemLabel(card),
    content: <CardOptionContent summary={card} state={null} aside={aside} note={null} />,
    options: shares.map((share) => shareOption(card, share)),
  };
}

/**
 * The label of a chosen share when the search does not list it: still held, only its card is
 * known so far, or already gone (a share an operation spent). It is never offered as a result.
 */
export function retainedShareOption(input: {
  readonly choice: InventoryShareChoice;
  readonly card: InventorySummaryDto | null;
  readonly shares: readonly InventoryShareDto[] | null;
}): SearchSelectOption {
  const value = inventoryShareChoiceKey(input.choice);
  const { card } = input;
  if (card === null) return { value, label: 'Завантаження…', disabled: true };
  const current = input.shares?.find(
    (share) => inventoryShareChoiceKey(inventoryShareChoiceOf(share)) === value,
  );
  if (current !== undefined) return { ...shareOption(card, current), disabled: true };
  return {
    value,
    label: selectedShareLabel(card, input.choice),
    selectedContent: selectedShareContent(card, input.choice),
    disabled: true,
  };
}
