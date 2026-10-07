import { Form, Select, Typography } from 'antd';
import { useEffect, useEffectEvent } from 'react';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { SearchSelect, type SearchSelectOption } from '../../../../renderer/lib/components';
import { formatInventoryItemLabel } from '../../../inventory';
import { useHolderShareOptionSource } from '../../api/operation-api';
import { mechanismTexts } from '../../model/mechanism-texts';
import { UNSELECTED_SHARE } from '../../model/mechanism-sides';
import {
  holderShareOffer,
  lineShareLaunch,
  parseShareValue,
  shareValue,
  sortedEligibleShares,
} from '../../model/share-key';
import { selectedShareContent, selectedShareLabel, shareEntry } from './share-options';

type ShareLine = { readonly inventoryItemId: string; readonly serviceOperationId: string };

type OperationLineShareSelectProps = {
  readonly id: string;
  readonly primitive: MovementPrimitive | null;
  /** The source holder; `null` means the place is not chosen yet, and the field is unavailable. */
  readonly holder: { readonly locationId: string; readonly personId: string | null } | null;
  readonly line: ShareLine;
  /** The shares of the line's number at the source holder; `null` means not read yet. */
  readonly itemShares: readonly AvailableBalanceDto[] | null;
  readonly summary: InventorySummaryDto | null;
  readonly summaryError: Error | null;
  /** Field values already chosen by other lines of the operation. */
  readonly takenValues: ReadonlySet<string>;
  /** The form schema error for the line's number or share. */
  readonly error: string | undefined;
  readonly onChange: (line: ShareLine) => void;
  readonly onBlur: () => void;
};

/**
 * The single «Майно» field of a line that takes property from a holder (spec §8.3, «Частка в
 * рядку»): choosing an option sets both the item and its share. An incoming line has no share and
 * keeps `InventoryItemSelect`.
 *
 * A deliberate exception to `FormField`: one control writes two form fields (`inventoryItemId` and
 * `serviceOperationId`), while `FormField` binds exactly one `name`. So this component keeps its
 * own `Form.Item`, takes both values as `line` and reports a choice through `onChange(line)`; the
 * line row binds both fields with `useController`.
 */
export function OperationLineShareSelect({ holder, ...props }: OperationLineShareSelectProps) {
  if (holder === null) {
    return (
      <Select
        id={props.id}
        aria-label="Майно"
        style={{ width: '100%' }}
        placeholder="Спершу оберіть місце зберігання"
        disabled
      />
    );
  }
  return <HolderShareSelect holder={holder} {...props} />;
}

function HolderShareSelect({
  id,
  primitive,
  holder,
  line,
  itemShares,
  summary,
  summaryError,
  takenValues,
  error,
  onChange,
  onBlur,
}: Omit<OperationLineShareSelectProps, 'holder'> & {
  readonly holder: NonNullable<OperationLineShareSelectProps['holder']>;
}) {
  const { inventoryItemId, serviceOperationId } = line;
  const texts = mechanismTexts(primitive);
  const launch = lineShareLaunch(primitive, serviceOperationId);
  const value = inventoryItemId === '' ? '' : shareValue(inventoryItemId, launch);
  const shares = itemShares === null ? null : sortedEligibleShares(primitive, itemShares);
  const selectedShare =
    launch === UNSELECTED_SHARE
      ? undefined
      : shares?.find((share) => (share.serviceOperationId ?? '') === launch);
  const soleShare = shares?.length === 1 ? shares[0] : undefined;
  const soleLaunch = soleShare === undefined ? null : (soleShare.serviceOperationId ?? '');

  // The holder's shares arrive by query after the line already got its item from a prefill or a
  // draft, and the chosen share must be in form state to submit, so the sole eligible share is
  // filled in once known. `needsSoleShare` admits only an unchosen or storage launch, so a saved
  // eligible share is never overwritten; a saved storage share the mechanism cannot take gives way
  // to the sole eligible one.
  const needsSoleShare =
    inventoryItemId !== '' &&
    soleLaunch !== null &&
    soleLaunch !== launch &&
    (launch === '' || launch === UNSELECTED_SHARE);
  const fillShare = useEffectEvent((serviceOperationId: string) =>
    onChange({ inventoryItemId, serviceOperationId }),
  );
  useEffect(() => {
    if (needsSoleShare && soleLaunch !== null) {
      fillShare(soleLaunch);
    }
  }, [inventoryItemId, needsSoleShare, soleLaunch]);

  const source = useHolderShareOptionSource({
    holder,
    offer: holderShareOffer(primitive),
    selectedValue: value,
    selectedOption: selectedOptionOf({ value, summary, selectedShare, shares }),
    selectedError: inventoryItemId === '' ? null : summaryError,
    toOption: (group) => shareEntry(group, { primitive, takenValues }),
  });

  const stateMessage =
    inventoryItemId === '' || shares === null || itemShares === null
      ? undefined
      : itemShares.length === 0
        ? texts.holderLacksItem
        : shares.length === 0
          ? (texts.noEligibleShareMessage ?? undefined)
          : selectedShare !== undefined || launch === UNSELECTED_SHARE
            ? undefined
            : launch === ''
              ? 'Оберіть стан і дату введення'
              : 'Майна з цим введенням більше немає у вибраному місці та особи';
  const message = error ?? stateMessage;

  return (
    <Form.Item validateStatus={message ? 'error' : ''} help={message} style={{ marginBottom: 0 }}>
      <SearchSelect
        id={id}
        label="Майно"
        popupWidth={560}
        placeholder="Не вказано"
        source={source}
        value={value}
        onChange={(next) => onChange(parseShareValue(next))}
        onBlur={onBlur}
        emptyNotice={
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>
            {texts.emptyHolderMessage}
          </Typography.Text>
        }
        popupAction={null}
      />
    </Form.Item>
  );
}

/**
 * The label of the chosen value when it is not on the loaded page: another search, a share the
 * holder no longer has, or a number for which a share still has to be chosen.
 */
function selectedOptionOf({
  value,
  summary,
  selectedShare,
  shares,
}: {
  readonly value: string;
  readonly summary: InventorySummaryDto | null;
  readonly selectedShare: AvailableBalanceDto | undefined;
  /** `null` means the shares are still being read (prefill, draft, a just-changed set of lines). */
  readonly shares: readonly AvailableBalanceDto[] | null;
}): SearchSelectOption | null {
  if (value === '') {
    return null;
  }
  if (summary === null) {
    // The card summary arrives with the shared lines query slightly later than the value.
    return { value, label: 'Завантаження…', disabled: true };
  }
  const cardLabel = formatInventoryItemLabel(summary);
  // Until the shares are read, the state is unknown: just the card, without a false «оберіть стан».
  if (shares === null) {
    return { value, label: cardLabel, disabled: true };
  }
  if (selectedShare === undefined) {
    return { value, label: `${cardLabel} · оберіть стан`, disabled: true };
  }
  if (shares.length === 1 && selectedShare.serviceOperationId === null) {
    return { value, label: cardLabel, disabled: true };
  }
  return {
    value,
    label: selectedShareLabel(summary, selectedShare, shares),
    selectedContent: selectedShareContent(summary, selectedShare, shares),
    disabled: true,
  };
}
