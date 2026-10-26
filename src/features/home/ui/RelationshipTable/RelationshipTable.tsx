import { Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import { useState, type Key } from 'react';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { longTableProps } from '../../../../renderer/lib/long-list';
import { homeDimensionLabels } from '../../../../shared/home/balance-analytics';
import type {
  HomeDistributionDimension,
  HomeRelationshipGroupDto,
  HomeRelationshipSort,
} from '../../../../shared/home/contract';
import { formatDistributionShare } from '../../model/distribution-presentation';
import {
  homeInventorySearch,
  type HomeDimensionSelection,
} from '../../model/home-inventory-search';

type RelationshipTableRow = {
  readonly uiKey: string;
  readonly name: string;
  readonly positionCount: number;
  readonly valueMinor: number;
  readonly relatedCount: number | null;
  readonly selections: readonly HomeDimensionSelection[];
  readonly children?: readonly RelationshipTableRow[];
};

type RelationshipTableSelection = {
  readonly primaryDimension: HomeDistributionDimension;
  readonly secondaryDimension: HomeDistributionDimension;
  readonly sort: HomeRelationshipSort;
  readonly page: number;
};

function isRelationshipSort(value: unknown): value is HomeRelationshipSort {
  return value === 'RELATIONS' || value === 'POSITIONS' || value === 'VALUE';
}

/** Renders exact two-dimensional intersections as standard Ant Design tree data. */
export function RelationshipTable({
  groups,
  selection,
  totalValueMinor,
  loading,
  onSortChange,
  onPageChange,
}: {
  readonly groups: readonly HomeRelationshipGroupDto[];
  readonly selection: RelationshipTableSelection;
  readonly totalValueMinor: number;
  readonly loading: boolean;
  readonly onSortChange: (sort: HomeRelationshipSort) => void;
  readonly onPageChange: (page: number) => void;
}) {
  const { primaryDimension, secondaryDimension, sort, page } = selection;
  const [expandedKeys, setExpandedKeys] = useState<readonly Key[]>([]);
  const rows: readonly RelationshipTableRow[] = groups.map((group) => {
    const primarySelection = {
      dimension: primaryDimension,
      key: group.key,
      referenceId: group.referenceId,
    } satisfies HomeDimensionSelection;
    return {
      uiKey: JSON.stringify(['PARENT', primaryDimension, group.key]),
      name: group.name,
      positionCount: group.positionCount,
      valueMinor: group.valueMinor,
      relatedCount: group.relatedCount,
      selections: [primarySelection],
      children: group.children.map((child) => ({
        uiKey: JSON.stringify([
          'CHILD',
          primaryDimension,
          group.key,
          secondaryDimension,
          child.key,
        ]),
        name: child.name,
        positionCount: child.positionCount,
        valueMinor: child.valueMinor,
        relatedCount: null,
        selections: [
          primarySelection,
          {
            dimension: secondaryDimension,
            key: child.key,
            referenceId: child.referenceId,
          },
        ],
      })),
    };
  });
  const visibleRowCount = rows
    .slice((page - 1) * 10, page * 10)
    .reduce(
      (count, row) =>
        count + 1 + (expandedKeys.includes(row.uiKey) ? (row.children?.length ?? 0) : 0),
      0,
    );
  const columns: ColumnsType<RelationshipTableRow> = [
    {
      title: 'Назва',
      render: (_value, row) => (
        <Link to="/inventory" search={homeInventorySearch(row.selections)}>
          {row.name}
        </Link>
      ),
    },
    {
      title: `Пов'язаних: ${homeDimensionLabels[secondaryDimension]}`,
      key: 'RELATIONS',
      dataIndex: 'relatedCount',
      sorter: true,
      sortDirections: ['descend'],
      sortOrder: sort === 'RELATIONS' ? 'descend' : null,
      render: (relatedCount: number | null) => relatedCount ?? '—',
    },
    {
      title: 'Позиції',
      key: 'POSITIONS',
      dataIndex: 'positionCount',
      sorter: true,
      sortDirections: ['descend'],
      sortOrder: sort === 'POSITIONS' ? 'descend' : null,
    },
    {
      title: 'Вартість',
      key: 'VALUE',
      sorter: true,
      sortDirections: ['descend'],
      sortOrder: sort === 'VALUE' ? 'descend' : null,
      render: (_value, row) => formatHryvnia(row.valueMinor),
    },
    {
      title: 'Частка вартості',
      render: (_value, row) => formatDistributionShare(row.valueMinor, totalValueMinor),
    },
  ];
  return (
    <Table<RelationshipTableRow>
      rowKey="uiKey"
      columns={columns}
      dataSource={rows}
      loading={loading}
      {...longTableProps({ rowCount: visibleRowCount })}
      expandable={{
        childrenColumnName: 'children',
        expandedRowKeys: expandedKeys,
        onExpandedRowsChange: setExpandedKeys,
        rowExpandable: (row) => (row.children?.length ?? 0) > 0,
      }}
      pagination={{
        current: page,
        pageSize: 10,
        showSizeChanger: false,
        showTotal: (total) => `Усього груп: ${total}`,
      }}
      onChange={(pagination, _filters, sorter, extra) => {
        if (extra.action === 'paginate' && pagination.current !== undefined) {
          onPageChange(pagination.current);
        }
        if (
          extra.action === 'sort' &&
          !Array.isArray(sorter) &&
          sorter.order &&
          isRelationshipSort(sorter.columnKey)
        ) {
          onSortChange(sorter.columnKey);
        }
      }}
    />
  );
}
