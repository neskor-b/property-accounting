import { catalogTableProps, type CatalogPagination } from '../../../../renderer/lib/catalog-table';
import { MoreOutlined } from '@ant-design/icons';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  App as AntdApp,
  Button,
  Dropdown,
  Empty,
  Flex,
  Popconfirm,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { type ReactNode, useState } from 'react';
import { matchesNameQuery } from '../../../../renderer/lib/match-name-query';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { referenceCopy } from '../../../references';
import {
  useDeactivateResponsiblePerson,
  usePersonAttributesQuery,
  useResponsiblePeopleQuery,
} from '../../api/responsible-people-api';
import { PersonAttributesModal } from '../PersonAttributesModal';
import { formatDateTime } from '../../../../renderer/lib/format-date';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';

const copy = referenceCopy.RESPONSIBLE_PERSON;

type ResponsiblePeopleSectionProps = {
  readonly query: string;
  readonly pagination: CatalogPagination;
  readonly searchField: ReactNode;
};

export function ResponsiblePeopleSection({
  query,
  searchField,
  pagination,
}: ResponsiblePeopleSectionProps) {
  const { notification } = AntdApp.useApp();
  const people = useResponsiblePeopleQuery({ includeInactive: true });
  const attributes = usePersonAttributesQuery();
  const deactivation = useDeactivateResponsiblePerson();
  const [attributesOpen, setAttributesOpen] = useState(false);
  const [deactivationTarget, setDeactivationTarget] = useState<ResponsiblePersonDto | null>(null);

  const navigate = useNavigate();
  const createPerson = () => void navigate({ to: '/settings/people/new' });
  const editPerson = (personId: string) =>
    void navigate({
      to: '/settings/people/$personId',
      params: { personId },
      search: { mode: 'edit' },
    });

  async function deactivatePerson(person: ResponsiblePersonDto): Promise<void> {
    try {
      await deactivation.mutateAsync(person.id);
      setDeactivationTarget(null);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  if (people.isLoading || attributes.isLoading)
    return <LoadingState description="Завантаження довідника…" />;
  const loadFailure = people.isError ? people.error : attributes.isError ? attributes.error : null;
  if (loadFailure) {
    return (
      <AlertState
        description={publicErrorOf(loadFailure, 'Не вдалося завантажити довідник')?.message}
      />
    );
  }

  // Only an active requisite that is not hidden by the «У таблиці» flag becomes a column.
  const tableAttributes = (attributes.data ?? []).filter(
    (attribute) => attribute.isActive && attribute.showInTable,
  );

  const allRows = people.data ?? [];
  const visibleRows = allRows.filter((row) => matchesNameQuery(row.name, query));
  // An empty table with a non-empty catalog means «the search found nothing», not «there are no records».
  const isSearchMiss = allRows.length > 0 && visibleRows.length === 0;

  const columns: ColumnsType<ResponsiblePersonDto> = [
    {
      title: 'ПІБ',
      align: 'left',
      render: (_, person) => (
        <Link to="/settings/people/$personId" params={{ personId: person.id }}>
          {person.name}
        </Link>
      ),
    },
    ...tableAttributes.map((attribute) => ({
      title: attribute.name,
      key: attribute.id,
      render: (_: unknown, person: ResponsiblePersonDto) =>
        person.attributeValues.find((entry) => entry.attributeId === attribute.id)?.value ?? '',
    })),
    {
      title: 'Стан',
      align: 'center',
      render: (_, person) =>
        person.isActive ? 'Активний' : <Tag aria-label="Неактивний запис">Неактивний</Tag>,
    },
    { title: 'Оновлено', align: 'center', render: (_, person) => formatDateTime(person.updatedAt) },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_, person) => (
        <Popconfirm
          open={deactivationTarget?.id === person.id}
          title={`Деактивувати «${person.name}»?`}
          description={copy.deactivateConfirm}
          okText="Деактивувати"
          cancelText="Скасувати"
          onConfirm={() => void deactivatePerson(person)}
          onCancel={() => setDeactivationTarget(null)}
        >
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'open', label: 'Відкрити' },
                { key: 'edit', label: 'Редагувати' },
                ...(person.isActive
                  ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
                  : []),
              ],
              onClick: ({ key }) => {
                if (key === 'open')
                  void navigate({
                    to: '/settings/people/$personId',
                    params: { personId: person.id },
                  });
                if (key === 'edit') editPerson(person.id);
                if (key === 'deactivate') setDeactivationTarget(person);
              },
            }}
          >
            <Button
              type="text"
              icon={<MoreOutlined />}
              aria-label={`Дії для ${person.name}`}
              loading={deactivation.isPending && deactivation.variables === person.id}
            />
          </Dropdown>
        </Popconfirm>
      ),
    },
  ];

  return (
    <section aria-labelledby="responsible-people-title">
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id="responsible-people-title" level={4} style={{ margin: 0 }}>
            {copy.sectionTitle}
          </Typography.Title>
          <InfoHint text={copy.hint} />
        </Flex>
        <Flex gap="small">
          <Button onClick={() => setAttributesOpen(true)}>Реквізити</Button>
          <Button type="primary" onClick={createPerson}>
            {copy.createLabel}
          </Button>
        </Flex>
      </Flex>
      <div style={{ marginBottom: 16 }}>{searchField}</div>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={visibleRows}
        {...catalogTableProps(pagination)}
        locale={{
          emptyText: isSearchMiss ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={`Нічого не знайдено за запитом «${query.trim()}»`}
            />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.emptyMessage}>
              <Button onClick={createPerson}>{copy.createLabel}</Button>
            </Empty>
          ),
        }}
      />
      <PersonAttributesModal open={attributesOpen} onClose={() => setAttributesOpen(false)} />
    </section>
  );
}
