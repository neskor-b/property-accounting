import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OperationCardLineDto } from '../../../../shared/operations/contract';
import type { MovementPrimitive } from '../../../../shared/operations/movement';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatShareState } from '../../../inventory';
import { mechanismTexts } from '../../model/mechanism-texts';
import { changesServiceState } from '../../model/mechanism-sides';
import styles from './OperationMovementTable.module.css';
import { longTableProps } from '../../../../renderer/lib/long-list';

/** A side of a movement as the card shows it: the place and the responsible person. */
export type OperationMovementSide = {
  readonly locationName: string | null;
  readonly personName: string | null;
};

type OperationMovementTableProps = {
  readonly primitive: MovementPrimitive;
  readonly lines: readonly OperationCardLineDto[];
  readonly source: OperationMovementSide;
  readonly destination: OperationMovementSide;
};

/**
 * A longer list scrolls the table itself, not the page: the header with the movement sides
 * stays visible, and the operation card does not grow endlessly downward. The threshold is exactly
 * the number of rows after which the table stops fitting on screen next to the
 * rest of the card.
 */
const SCROLLING_FROM_LINE_COUNT = 12;

function SideHeading({
  label,
  side,
}: {
  readonly label: string;
  readonly side: OperationMovementSide;
}) {
  return (
    <div className={styles.sideHeading}>
      <span className={styles.sideLabel}>{label}</span>
      <span className={styles.sideLocation}>{side.locationName ?? 'Поза обліком'}</span>
      <span className={styles.sidePerson}>{side.personName ?? 'Без відповідальної особи'}</span>
    </div>
  );
}

function balanceCell(quantityMilli: number | undefined, unit: string) {
  return (
    <Typography.Text className={styles.numericValue}>
      {quantityMilli === undefined ? '—' : formatQuantity(quantityMilli, unit)}
    </Typography.Text>
  );
}

/**
 * A state mechanism shows the change of a share's state at its holder: «Петро · на зберіганні → в
 * експлуатації з 05.10.2026»; a movement shows the state of the share it carries (share spec §5.2).
 */
function shareStateText(
  primitive: MovementPrimitive,
  line: OperationCardLineDto,
  holder: OperationMovementSide,
): string {
  if (changesServiceState(primitive)) {
    const holderName = holder.personName ?? holder.locationName ?? '—';
    return `${holderName} · ${formatShareState(line.sourceServedSince)} → ${formatShareState(line.destinationServedSince)}`;
  }
  return formatShareState(
    primitive === 'INCOMING' ? line.destinationServedSince : line.sourceServedSince,
  );
}

/**
 * A movement side lives in the header of its column group: it is the same for all
 * rows, so as a separate column it would repeat the same value N times, and as a
 * separate block above the table it would tear the name of the place from the numbers that
 * belong to it. There is deliberately no «Зміна» column: it equals the quantity in the operation
 * with the sign that the side header already sets.
 */
function operationLineColumns({
  primitive,
  holder,
  source,
  destination,
}: {
  readonly primitive: MovementPrimitive;
  /** The holder of a state mechanism; not read for a movement. */
  readonly holder: OperationMovementSide;
  readonly source: OperationMovementSide | null;
  readonly destination: OperationMovementSide | null;
}): ColumnsType<OperationCardLineDto> {
  const texts = mechanismTexts(primitive);
  function balanceGroup(
    impact: 'sourceQuantityImpact' | 'destinationQuantityImpact',
    heading: ReactNode,
  ): ColumnsType<OperationCardLineDto>[number] {
    return {
      title: heading,
      children: [
        {
          title: 'До операції',
          key: `${impact}-before`,
          align: 'right',
          width: 148,
          render: (_: unknown, line) => balanceCell(line[impact]?.beforeMilli, line.unit),
        },
        {
          title: 'Після операції',
          key: `${impact}-after`,
          align: 'right',
          width: 148,
          render: (_: unknown, line) => balanceCell(line[impact]?.afterMilli, line.unit),
        },
      ],
    };
  }

  return [
    {
      title: 'Майно',
      key: 'inventory',
      render: (_: unknown, line) => (
        // §8: a mention of property leads to its card. The nomenclature number lives inside
        // the same link: one control per entity in a row.
        <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
          {line.inventoryName}
          <Typography.Text type="secondary" className={styles.nomenclatureNumber}>
            {`· ${line.nomenclatureNumber}`}
          </Typography.Text>
        </Link>
      ),
    },
    {
      title: 'Кількість',
      dataIndex: 'quantityMilli',
      align: 'right',
      width: 148,
      render: (quantityMilli: number, line) => (
        <Typography.Text strong className={styles.numericValue}>
          {formatQuantity(quantityMilli, line.unit)}
        </Typography.Text>
      ),
    },
    {
      title: 'Експлуатація',
      key: 'service',
      render: (_: unknown, line) => shareStateText(primitive, line, holder),
    },
    ...(source
      ? [
          balanceGroup(
            'sourceQuantityImpact',
            <SideHeading label={texts.sourceSideLabel} side={source} />,
          ),
        ]
      : []),
    ...(destination
      ? [
          balanceGroup(
            'destinationQuantityImpact',
            <SideHeading label={texts.destinationSideLabel} side={destination} />,
          ),
        ]
      : []),
  ];
}

export function OperationMovementTable({
  primitive,
  lines,
  source,
  destination,
}: OperationMovementTableProps) {
  // A side with balances is a side in the accounting: an intake has no source, a
  // write-off has no recipient, and there must be no columns for them either.
  const hasSource = lines.some((line) => line.sourceQuantityImpact !== null);
  const hasDestination = lines.some((line) => line.destinationQuantityImpact !== null);

  return (
    <div className={styles.content}>
      <Table
        // Converted journal rows can share an item/date. Card order is immutable and SQL-ordered.
        rowKey="cardRowIndex"
        size="small"
        bordered
        pagination={false}
        columns={operationLineColumns({
          primitive,
          holder: source,
          source: hasSource ? source : null,
          destination: hasDestination ? destination : null,
        })}
        dataSource={lines.map((line, cardRowIndex) => ({ ...line, cardRowIndex }))}
        {...longTableProps({
          rowCount: lines.length,
          scrollFromRowCount: SCROLLING_FROM_LINE_COUNT,
        })}
      />

      <Typography.Text type="secondary" className={styles.explanation}>
        Для проведеної операції показано залишок у фактичному порядку проведення; для чернетки —
        прогноз від поточного залишку.
      </Typography.Text>
    </div>
  );
}
