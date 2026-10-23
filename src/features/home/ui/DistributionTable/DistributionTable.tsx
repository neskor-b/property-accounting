import { Table } from 'antd';
import { Link } from '@tanstack/react-router';
import type {
  HomeDistributionDimension,
  HomeDistributionRowDto,
} from '../../../../shared/home/contract';
import { formatHryvnia } from '../../../../renderer/lib/format-hryvnia';
import {
  distributionInventorySearch,
  formatDistributionShare,
} from '../../model/distribution-presentation';
/** People are scoped to this place; their links retain both sides of the holder filter. */
function LocationPeople({
  location,
  totalValueMinor,
}: {
  readonly location: HomeDistributionRowDto;
  readonly totalValueMinor: number;
}) {
  return (
    <Table
      size="small"
      rowKey="key"
      dataSource={[...(location.people ?? [])]}
      pagination={{
        pageSize: 10,
        showSizeChanger: false,
        showTotal: (total) => `Усього осіб: ${total}`,
      }}
      columns={[
        {
          title: 'Відповідальна особа',
          render: (_, person) => (
            <Link
              to="/inventory"
              search={{
                ...distributionInventorySearch('PERSON', person),
                locationId: location.referenceId ?? undefined,
              }}
            >
              {person.name}
            </Link>
          ),
        },
        { title: 'Позиції', dataIndex: 'positionCount' },
        { title: 'Вартість', render: (_, person) => formatHryvnia(person.valueMinor) },
        {
          title: 'Частка вартості',
          render: (_, person) => formatDistributionShare(person.valueMinor, totalValueMinor),
        },
      ]}
    />
  );
}

/** Full keyboard-accessible alternative to the chart, using the same global value denominator. */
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
      dataSource={[...groups]}
      expandable={
        dimension === 'LOCATION'
          ? {
              rowExpandable: (location) => (location.people?.length ?? 0) > 0,
              expandedRowRender: (location) => (
                <LocationPeople location={location} totalValueMinor={totalValueMinor} />
              ),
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
          title: 'Назва',
          render: (_, group) => (
            <Link to="/inventory" search={distributionInventorySearch(dimension, group)}>
              {group.name}
            </Link>
          ),
        },
        { title: 'Позиції', dataIndex: 'positionCount' },
        { title: 'Вартість', render: (_, group) => formatHryvnia(group.valueMinor) },
        {
          title: 'Частка вартості',
          render: (_, group) => formatDistributionShare(group.valueMinor, totalValueMinor),
        },
      ]}
    />
  );
}
