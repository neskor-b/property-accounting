import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { OperationCardLineDto } from '../../../../shared/contracts';
import type { MovementPrimitive } from '../../../../shared/schemas';
import { formatQuantity } from '../../../../renderer/lib/format-quantity';
import { formatShareState } from '../../lib/format-share';
import { changesServiceState } from '../../model/mechanism-sides';
import styles from './OperationMovementTable.module.css';

/** Сторона руху так, як її показує картка: місце й відповідальна особа. */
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
 * Довший перелік скролить саму таблицю, а не сторінку: шапка зі сторонами руху
 * лишається видимою, а картка операції не росте нескінченно вниз. Поріг — рівно
 * та кількість рядків, після якої таблиця перестає вміщатися в екран поруч із
 * рештою картки.
 */
const SCROLLING_FROM_LINE_COUNT = 12;
const SCROLLING_BODY_HEIGHT = 420;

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
 * Механізм стану показує зміну стану частки в її тримача — «Петро · на зберіганні → в
 * експлуатації з 05.10.2026»; рух показує стан частки, яку він переносить (спека часток §5.2).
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
 * Сторона руху живе в заголовку своєї групи колонок: вона однакова для всіх
 * рядків, тож окремою колонкою повторювала б те саме значення N разів, а
 * окремим блоком над таблицею — відривала б назву місця від чисел, які їй
 * належать. Колонки «Зміна» немає свідомо: вона дорівнює кількості в операції
 * зі знаком, який уже задає заголовок сторони.
 */
function operationLineColumns({
  primitive,
  holder,
  source,
  destination,
}: {
  readonly primitive: MovementPrimitive;
  /** Тримач механізму стану; для руху не читається. */
  readonly holder: OperationMovementSide;
  readonly source: OperationMovementSide | null;
  readonly destination: OperationMovementSide | null;
}): ColumnsType<OperationCardLineDto> {
  const isStateChange = changesServiceState(primitive);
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
        // §8: згадка майна веде на його картку. Інвентарний номер живе всередині
        // того самого посилання — один елемент керування на одну сутність у рядку.
        <Link to="/inventory/$inventoryId" params={{ inventoryId: line.inventoryItemId }}>
          {line.inventoryName}
          <Typography.Text type="secondary" className={styles.inventoryNumber}>
            {`· ${line.inventoryNumber}`}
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
            <SideHeading
              label={
                isStateChange
                  ? primitive === 'COMMISSION'
                    ? 'На зберіганні'
                    : 'В експлуатації — вибране введення'
                  : 'Сторона вибуття'
              }
              side={source}
            />,
          ),
        ]
      : []),
    ...(destination
      ? [
          balanceGroup(
            'destinationQuantityImpact',
            <SideHeading
              label={
                isStateChange
                  ? primitive === 'COMMISSION'
                    ? 'В експлуатації'
                    : 'На зберіганні'
                  : 'Сторона надходження'
              }
              side={destination}
            />,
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
  // Сторона з залишками — це сторона в обліку: у надходження немає джерела, у
  // вибуття немає отримувача, і колонок для них теж бути не повинно.
  const hasSource = lines.some((line) => line.sourceQuantityImpact !== null);
  const hasDestination = lines.some((line) => line.destinationQuantityImpact !== null);

  return (
    <div className={styles.content}>
      <Table
        // Одна операція може брати кілька часток одного номера: рядок — це частка.
        rowKey={(line) => `${line.inventoryItemId}:${line.serviceOperationId ?? ''}`}
        size="small"
        bordered
        pagination={false}
        columns={operationLineColumns({
          primitive,
          holder: source,
          source: hasSource ? source : null,
          destination: hasDestination ? destination : null,
        })}
        dataSource={[...lines]}
        scroll={lines.length > SCROLLING_FROM_LINE_COUNT ? { y: SCROLLING_BODY_HEIGHT } : undefined}
      />

      <Typography.Text type="secondary" className={styles.explanation}>
        Для проведеної операції показано залишок у фактичному порядку проведення; для чернетки —
        прогноз від поточного залишку.
      </Typography.Text>
    </div>
  );
}
