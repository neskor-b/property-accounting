import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import type { SearchSelectEntry } from '../../../../renderer/lib/components';
import { formatInventoryItemLabel } from '../../../inventory';
import type { HolderShareGroup } from '../../api/operation-api';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { formatShareOption, formatShareState } from '../../lib/format-share';
import { shareValue, sortedEligibleShares } from '../../model/share-key';
import {
  CardOptionContent,
  SelectedShareContent,
  ShareOptionContent,
} from './ShareOptionContent';

const takenNote = 'уже в операції';
const takenSuffix = ` · ${takenNote}`;

/** Several commissionings on one date are told apart by the ordinal among the commissionings of that date. */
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

/** The label of a closed field: the card and the share state, because the state alone without a card names nothing. */
export function selectedShareLabel(
  summary: InventorySummaryDto,
  share: AvailableBalanceDto,
  shares: readonly AvailableBalanceDto[],
): string {
  return `${formatInventoryItemLabel(summary)} · ${shareStateText(share, shares)}`;
}

/** The same for a closed field: the card as text, the state as a label on the right. */
export function selectedShareContent(
  summary: InventorySummaryDto,
  share: AvailableBalanceDto,
  shares: readonly AvailableBalanceDto[],
) {
  return (
    <SelectedShareContent
      cardLabel={formatInventoryItemLabel(summary)}
      state={share.servedSince === null ? 'storage' : 'service'}
      text={shareStateText(share, shares)}
    />
  );
}

function shareStateText(share: AvailableBalanceDto, shares: readonly AvailableBalanceDto[]): string {
  return `${formatShareState(share.servedSince)}${sameDateOrdinal(share, shares)}`;
}

/**
 * One field entry: a card with a single share in storage is an ordinary option, as for property with no
 * service; otherwise a group with the card in the header and an option for every suitable share.
 * The page does not bring cards without a suitable share (`holderShareState`); if the balance changed
 * between reads, the card stays as an unavailable option with an explanation.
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
  const quantityOf = (quantityMilli: number) => formatQuantity(quantityMilli, summary.unit);

  if (shares.length === 0) {
    const reason = 'немає придатної частки';
    return {
      value: shareValue(summary.id, 'none'),
      label: `${cardLabel} · ${reason}`,
      content: <CardOptionContent summary={summary} state={null} aside={null} note={reason} />,
      disabled: true,
    };
  }

  // A group of one share only doubles the entry: the card and its single share are one row. A share in
  // storage has no label (this is how ordinary property looks); a commissioned one has the state label on the right.
  const soleShare = shares.length === 1 ? shares[0] : undefined;
  if (soleShare !== undefined) {
    const value = shareValue(summary.id, soleShare.serviceOperationId ?? '');
    const taken = context.takenValues.has(value);
    const isStored = soleShare.serviceOperationId === null;
    const label = isStored ? cardLabel : selectedShareLabel(summary, soleShare, shares);
    return {
      value,
      label: taken ? `${label}${takenSuffix}` : label,
      selectedLabel: label,
      ...(isStored ? {} : { selectedContent: selectedShareContent(summary, soleShare, shares) }),
      content: (
        <CardOptionContent
          summary={summary}
          state={isStored ? null : shareStateText(soleShare, shares)}
          aside={quantityOf(soleShare.quantityMilli)}
          note={taken ? takenNote : null}
        />
      ),
      disabled: taken,
    };
  }

  const totalMilli = shares.reduce((sum, share) => sum + share.quantityMilli, 0);
  const groupAside = `${formatUkrainianCount(shares.length, {
    one: 'частка',
    few: 'частки',
    other: 'часток',
  })} · ${quantityOf(totalMilli)}`;

  return {
    key: summary.id,
    label: cardLabel,
    content: <CardOptionContent summary={summary} state={null} aside={groupAside} note={null} />,
    options: shares.map((share) => {
      const value = shareValue(summary.id, share.serviceOperationId ?? '');
      const taken = context.takenValues.has(value);
      const label = `${formatShareOption(share, summary.unit)}${sameDateOrdinal(share, shares)}`;
      return {
        value,
        label: taken ? `${label}${takenSuffix}` : label,
        content: (
          <ShareOptionContent
            state={share.servedSince === null ? 'storage' : 'service'}
            text={shareStateText(share, shares)}
            quantity={quantityOf(share.quantityMilli)}
            note={taken ? takenNote : null}
          />
        ),
        selectedLabel: selectedShareLabel(summary, share, shares),
        selectedContent: selectedShareContent(summary, share, shares),
        disabled: taken,
      };
    }),
  };
}
