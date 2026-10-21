import { Link } from '@tanstack/react-router';
import { Empty, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';
import { longTableProps } from '../../../../renderer/lib/long-list';

type Props = {
  readonly people: readonly ResponsiblePersonDto[];
};

const columns: ColumnsType<ResponsiblePersonDto> = [
  {
    title: 'ПІБ',
    render: (_, person) => (
      <Link to="/settings/people/$personId" params={{ personId: person.id }}>
        {person.name}
      </Link>
    ),
  },
  {
    title: 'Стан',
    align: 'center',
    render: (_, person) => (person.isActive ? 'Активна' : <Tag>Неактивна</Tag>),
  },
];

// View only: assignments are changed through the card's edit form.
export function LocationAssignedPeople({ people }: Props) {
  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={people}
      pagination={false}
      {...longTableProps({ rowCount: people.length })}
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="За цим місцем ще не закріплено осіб"
          />
        ),
      }}
    />
  );
}
