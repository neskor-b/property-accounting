import { Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Empty, Popconfirm, Table, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import { useUnassignPersonFromLocation } from '../../api/responsible-people-api';

type Props = {
  readonly locationId: string;
  readonly people: readonly ResponsiblePersonDto[];
};

export function LocationAssignedPeople({ locationId, people }: Props) {
  const { notification } = AntdApp.useApp();
  const unassignment = useUnassignPersonFromLocation();

  async function unassign(person: ResponsiblePersonDto): Promise<void> {
    try {
      await unassignment.mutateAsync({ locationId, personId: person.id });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкріпити особу'));
    }
  }

  const columns: ColumnsType<ResponsiblePersonDto> = [
    {
      title: 'ПІБ',
      render: (_, person) => <Link to="/settings/people/$personId" params={{ personId: person.id }}>{person.name}</Link>,
    },
    {
      title: 'Стан',
      align: 'center',
      render: (_, person) => (person.isActive ? 'Активна' : <Tag>Неактивна</Tag>),
    },
    {
      title: 'Дії',
      align: 'center',
      width: 140,
      render: (_, person) => (
        <Popconfirm
          title={`Відкріпити «${person.name}» від місця?`}
          description="Залишки й операції не зміняться: закріплення лише підказує вибір особи."
          okText="Відкріпити"
          cancelText="Скасувати"
          onConfirm={() => void unassign(person)}
        >
          <Button type="link" danger loading={unassignment.isPending && unassignment.variables?.personId === person.id}>
            Відкріпити
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <Table
      rowKey="id"
      columns={columns}
      dataSource={people}
      pagination={false}
      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="За цим місцем ще не закріплено осіб" /> }}
    />
  );
}
