import { Form, Select, Typography } from 'antd';
import { useEffect } from 'react';
import type { AvailableBalanceDto, InventorySummaryDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { SearchSelect, type SearchSelectOption } from '../../../../renderer/lib/components';
import { formatInventoryItemLabel } from '../../../inventory';
import { useHolderShareOptionSource } from '../../api/operation-api';
import {
  changesServiceState,
  eligibleShares,
  UNSELECTED_SHARE,
} from '../../model/mechanism-sides';
import {
  lineShareLaunch,
  parseShareValue,
  selectedShareContent,
  selectedShareLabel,
  shareEntry,
  shareValue,
  sortedEligibleShares,
} from './share-options';

type ShareLine = { readonly inventoryItemId: string; readonly serviceOperationId: string };

type OperationLineShareSelectProps = {
  readonly id: string;
  readonly primitive: MovementPrimitive | null;
  /** Тримач джерела; `null` — місце ще не обране, і поле недоступне. */
  readonly holder: { readonly locationId: string; readonly personId: string | null } | null;
  readonly line: ShareLine;
  /** Частки номера рядка в тримача джерела; `null` — ще не прочитано. */
  readonly itemShares: readonly AvailableBalanceDto[] | null;
  readonly summary: InventorySummaryDto | null;
  readonly summaryError: Error | null;
  /** Значення поля, які вже обрали інші рядки операції. */
  readonly takenValues: ReadonlySet<string>;
  /** Помилка схеми форми для номера або частки рядка. */
  readonly error: string | undefined;
  readonly onChange: (line: ShareLine) => void;
  readonly onBlur: () => void;
};

/**
 * Одне поле «Майно» для рядка, що бере майно в тримача (спека §8.3, «Частка в рядку»): вибір
 * варіанта задає і номер, і частку. Рядок надходження частки не має і лишається з
 * `InventoryItemSelect`.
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

const unavailableMessage = (primitive: MovementPrimitive | null) =>
  changesServiceState(primitive)
    ? 'Цього майна немає у вибраному місці та особи. Виберіть інше майно або змініть місце чи особу.'
    : 'Цього майна немає у вибраного джерела. Виберіть інше майно або змініть джерело.';

function emptyHolderMessage(primitive: MovementPrimitive | null): string {
  if (primitive === 'COMMISSION') return 'У вибраного тримача немає майна на зберіганні.';
  if (primitive === 'DECOMMISSION') return 'У вибраного тримача немає майна в експлуатації.';
  return 'У вибраного джерела немає доступного майна.';
}

const noEligibleShareMessage: Partial<Record<MovementPrimitive, string>> = {
  COMMISSION: 'У вибраному місці та відповідальної особи немає цього майна на зберіганні',
  DECOMMISSION: 'У вибраному місці та відповідальної особи немає цього майна в експлуатації',
};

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
  const launch = lineShareLaunch(primitive, serviceOperationId);
  const value = inventoryItemId === '' ? '' : shareValue(inventoryItemId, launch);
  const shares = itemShares === null ? null : sortedEligibleShares(primitive, itemShares);
  const selectedShare =
    launch === UNSELECTED_SHARE
      ? undefined
      : shares?.find((share) => (share.serviceOperationId ?? '') === launch);
  const soleShare = shares?.length === 1 ? shares[0] : undefined;
  const soleLaunch = soleShare === undefined ? null : (soleShare.serviceOperationId ?? '');

  // Частки тримача приходять запитом уже після того, як рядок отримав номер із передзаповнення
  // чи чернетки (docs/rules/renderer.md §8): єдина придатна частка підставляється, щойно стає
  // відомою. Обрану користувачем частку ефект не перезаписує — лише незаповнену або частку на
  // зберіганні, якої для цього механізму немає.
  const needsSoleShare =
    inventoryItemId !== '' &&
    soleLaunch !== null &&
    soleLaunch !== launch &&
    (launch === '' || launch === UNSELECTED_SHARE);
  useEffect(() => {
    if (needsSoleShare && soleLaunch !== null) {
      onChange({ inventoryItemId, serviceOperationId: soleLaunch });
    }
  }, [inventoryItemId, needsSoleShare, onChange, soleLaunch]);

  const source = useHolderShareOptionSource({
    holder,
    // Картка, з якої механізм нічого не візьме (усе вже введено — при введенні), у полі не
    // з'являється: недоступні варіанти лише заважали б шукати потрібну.
    offer: {
      key: primitive ?? 'ANY',
      includes: (group) => eligibleShares(primitive, group.shares).length > 0,
    },
    selectedValue: value,
    selectedOption: selectedOptionOf({ value, summary, selectedShare, shares }),
    selectedError: inventoryItemId === '' ? null : summaryError,
    toOption: (group) => shareEntry(group, { primitive, takenValues }),
  });

  const stateMessage =
    inventoryItemId === '' || shares === null || itemShares === null
      ? undefined
      : itemShares.length === 0
        ? unavailableMessage(primitive)
        : shares.length === 0
          ? (primitive === null ? undefined : noEligibleShareMessage[primitive])
          : selectedShare !== undefined || launch === UNSELECTED_SHARE
            ? undefined
            : launch === ''
              ? 'Оберіть стан і дату введення'
              : 'Майна з цим введенням більше немає у вибраному місці та особи';
  const message = error ?? stateMessage;

  return (
    <Form.Item
      validateStatus={message ? 'error' : ''}
      help={message}
      style={{ marginBottom: 0 }}
    >
      <SearchSelect
        id={id}
        label="Майно"
        popupWidth={560}
        placeholder="Не вказано"
        source={source}
        value={value}
        onChange={(next) => onChange(parseShareValue(next))}
        onBlur={onBlur}
        disabled={false}
        emptyNotice={
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>
            {emptyHolderMessage(primitive)}
          </Typography.Text>
        }
        popupAction={null}
      />
    </Form.Item>
  );
}

/**
 * Підпис обраного значення, коли його немає на завантаженій сторінці: інший пошук, частка, якої
 * в тримача вже немає, або номер, для якого частку ще треба обрати.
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
  /** `null` — частки ще читаються (передзаповнення, чернетка, щойно змінений набір рядків). */
  readonly shares: readonly AvailableBalanceDto[] | null;
}): SearchSelectOption | null {
  if (value === '') {
    return null;
  }
  if (summary === null) {
    // Зведення картки приходить спільним запитом рядків трохи пізніше за значення.
    return { value, label: 'Завантаження…', disabled: true };
  }
  const cardLabel = formatInventoryItemLabel(summary);
  // Поки частки не прочитано, стан невідомий: лише картка, без хибного «оберіть стан».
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
