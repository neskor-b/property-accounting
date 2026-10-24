import { Table } from 'antd';
import { useState, type Key } from 'react';
import { Link } from '@tanstack/react-router';
import type {
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../../shared/home/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { longTableProps } from '../../../../renderer/lib/long-list';
import { formatDistributionShare } from '../../model/distribution-presentation';
import { homeInventorySearch } from '../../model/home-inventory-search';

type DistributionTreeRow = Omit<HomeDistributionRowDto, 'children'> & {
  readonly kind: 'GROUP' | 'PERSON';
  readonly locationId?: string;
  readonly children?: readonly DistributionTreeRow[];
};

/** Uses the same location/person tree as the original home table, with scoped child links. */
export function DistributionTable({
  groups,
  dimension,
  totalValueMinor,
  page,
  onPageChange,
}: {
  readonly groups: readonly HomeDistributionRowDto[];
  readonly dimension: HomeDistributionDimension;
  readonly totalValueMinor: number;
  readonly page: number;
  readonly onPageChange: (page: number) => void;
}) {
  const [expandedKeys, setExpandedKeys] = useState<readonly Key[]>([]);
  const rows: DistributionTreeRow[] = groups.map((group) => ({
    ...group,
    kind: 'GROUP',
    children:
      dimension === 'LOCATION'
        ? (group.children ?? []).map((person) => ({
            ...person,
            kind: 'PERSON',
            locationId: group.referenceId ?? undefined,
            key: JSON.stringify([group.key, person.key]),
          }))
        : undefined,
  }));
  const visibleRowCount = rows
    .slice((page - 1) * 10, page * 10)
    .reduce(
      (count, row) =>
        count + 1 + (expandedKeys.includes(row.key) ? (row.children?.length ?? 0) : 0),
      0,
    );
  return (
    <Table<DistributionTreeRow>
      size="small"
      rowKey="key"
      dataSource={rows}
      {...longTableProps({ rowCount: visibleRowCount })}
      expandable={
        dimension === 'LOCATION'
          ? {
              childrenColumnName: 'children',
              expandedRowKeys: expandedKeys,
              onExpandedRowsChange: setExpandedKeys,
              rowExpandable: (row) => row.kind === 'GROUP' && (row.children?.length ?? 0) > 0,
            }
          : undefined
      }
      pagination={{
        current: page,
        pageSize: 10,
        showSizeChanger: false,
        onChange: onPageChange,
        showTotal: (total) => `Усього груп: ${total}`,
      }}
      columns={[
        {
          title: dimension === 'LOCATION' ? 'Місце / відповідальна особа' : 'Назва',
          render: (_, row) => (
            <Link
              to="/inventory"
              search={
                row.kind === 'PERSON'
                  ? homeInventorySearch([
                      {
                        dimension: 'LOCATION',
                        key: row.locationId ?? '',
                        referenceId: row.locationId ?? null,
                      },
                      { dimension: 'PERSON', key: row.key, referenceId: row.referenceId },
                    ])
                  : homeInventorySearch([
                      { dimension, key: row.key, referenceId: row.referenceId },
                    ])
              }
            >
              {row.name}
            </Link>
          ),
        },
        { title: 'Позиції', dataIndex: 'positionCount' },
        { title: 'Вартість', render: (_, row) => formatHryvnia(row.valueMinor) },
        {
          title: 'Частка вартості',
          render: (_, row) => formatDistributionShare(row.valueMinor, totalValueMinor),
        },
      ]}
    />
  );
}
