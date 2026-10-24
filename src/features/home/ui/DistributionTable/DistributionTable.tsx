import { Table } from 'antd';
import { Link } from '@tanstack/react-router';
import type {
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../../shared/home/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import { longTableProps } from '../../../../renderer/lib/long-list';
import { formatDistributionShare } from '../../model/distribution-presentation';
import { homeInventorySearch } from '../../model/home-inventory-search';

/** Shows one-dimensional balance groups with exact positive-balance drill-downs. */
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
  return (
    <Table<HomeDistributionRowDto>
      size="small"
      rowKey="key"
      dataSource={groups}
      {...longTableProps({ rowCount: Math.min(10, groups.length) })}
      pagination={{
        current: page,
        pageSize: 10,
        showSizeChanger: false,
        onChange: onPageChange,
        showTotal: (total) => `Усього груп: ${total}`,
      }}
      columns={[
        {
          title: 'Назва',
          render: (_, row) => (
            <Link
              to="/inventory"
              search={homeInventorySearch([
                { dimension, key: row.key, referenceId: row.referenceId },
              ])}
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
