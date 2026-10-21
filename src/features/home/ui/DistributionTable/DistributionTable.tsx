import { Empty, Table, Typography } from 'antd';
import { Link } from '@tanstack/react-router';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import type { HomeDashboardDto } from '../../../../shared/home/contract';

import { formatHomeSharePercent, getHomeSharePercent } from '../../model/home-share';
import { isDistributionParentRow } from '../../model/distribution-row';
import styles from './DistributionTable.module.css';
import { longTableProps } from '../../../../renderer/lib/long-list';

type DistributionRow = HomeDashboardDto['valueByLocation'][number]['children'][number] & {
  readonly children?: readonly DistributionRow[];
};

type DistributionTableProps = {
  readonly rows: HomeDashboardDto['valueByLocation'];
  readonly totalValueMinor: number;
};

/**
 * Stock value per storage location, expandable to the responsible persons in
 * it, each with its share of the total value. Names link to the filtered
 * inventory.
 */
export function DistributionTable({ rows, totalValueMinor }: DistributionTableProps) {
  return (
    <Table
      size="small"
      pagination={false}
      {...longTableProps({ rowCount: rows.length })}
      styles={{ section: { border: 0 } }}
      rowKey={(item) =>
        `${'children' in item ? 'location' : 'person'}:${item.referenceId ?? 'unassigned'}`
      }
      dataSource={[...rows] as DistributionRow[]}
      rowClassName={(item) => (isDistributionParentRow(item) ? styles.parentRow : '')}
      columns={[
        {
          title: 'Місце / відповідальна особа',
          align: 'left' as const,
          dataIndex: 'name',
          render: (name: string, item: DistributionRow) => {
            if (item.referenceId === null) return name;
            return 'children' in item ? (
              <Link to="/inventory" search={{ query: '', locationId: item.referenceId }}>
                {name}
              </Link>
            ) : (
              <Link
                className={styles.childRow}
                to="/inventory"
                search={{ query: '', personId: item.referenceId }}
              >
                {name}
              </Link>
            );
          },
        },
        { title: 'Позицій', align: 'center' as const, dataIndex: 'positionCount', width: 100 },
        {
          title: 'Вартість',
          align: 'center' as const,
          width: 160,
          render: (_: unknown, item: DistributionRow) => formatHryvnia(item.valueMinor),
        },
        {
          title: 'Частка',
          align: 'center' as const,
          width: 210,
          render: (_: unknown, item: DistributionRow) => {
            const percent = getHomeSharePercent(item.valueMinor, totalValueMinor);
            return (
              <div className={styles.shareCell}>
                <div className={styles.shareTrack} aria-hidden="true">
                  <span className={styles.shareFill} style={{ width: `${percent}%` }} />
                </div>
                <Typography.Text className={styles.shareLabel}>
                  {formatHomeSharePercent(item.valueMinor, totalValueMinor)}
                </Typography.Text>
              </div>
            );
          },
        },
      ]}
      expandable={{
        defaultExpandAllRows: false,
        childrenColumnName: 'children',
        rowExpandable: (item) => (item.children?.length ?? 0) > 0,
      }}
      locale={{
        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Залишків ще немає" />,
      }}
    />
  );
}
