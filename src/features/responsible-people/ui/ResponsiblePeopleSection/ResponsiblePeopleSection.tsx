import { MoreOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Empty, Flex, Popconfirm, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useState } from 'react';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import { referenceCopy } from '../../../references';
import {
  useDeactivateResponsiblePerson,
  usePersonAttributesQuery,
  useResponsiblePeopleQuery,
} from '../../api/responsible-people-api';
import { PersonAttributesModal } from '../PersonAttributesModal';
import { ResponsiblePersonModal } from '../ResponsiblePersonModal';

const copy = referenceCopy.RESPONSIBLE_PERSON;

type PersonModalState = { readonly person: ResponsiblePersonDto | null };

export function ResponsiblePeopleSection() {
  const { notification } = AntdApp.useApp();
  const people = useResponsiblePeopleQuery({ includeInactive: true });
  const attributes = usePersonAttributesQuery();
  const deactivation = useDeactivateResponsiblePerson();
  const [personModal, setPersonModal] = useState<PersonModalState | null>(null);
  // Форма особи монтується наново при кожному відкритті, щоб `defaultValues` брались з потрібної особи.
  const [personSession, setPersonSession] = useState(0);
  const [attributesOpen, setAttributesOpen] = useState(false);
  const [deactivationTarget, setDeactivationTarget] = useState<ResponsiblePersonDto | null>(null);

  function openPerson(person: ResponsiblePersonDto | null): void {
    setPersonSession((session) => session + 1);
    setPersonModal({ person });
  }

  async function deactivatePerson(person: ResponsiblePersonDto): Promise<void> {
    try {
      await deactivation.mutateAsync(person.id);
      setDeactivationTarget(null);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  if (people.isLoading || attributes.isLoading) return <LoadingState description="Завантаження довідника…" />;
  const loadFailure = people.isError ? people.error : attributes.isError ? attributes.error : null;
  if (loadFailure) {
    return <AlertState description={publicErrorOf(loadFailure, 'Не вдалося завантажити довідник')?.message} />;
  }

  const activeAttributes = (attributes.data ?? []).filter((attribute) => attribute.isActive);

  const columns: ColumnsType<ResponsiblePersonDto> = [
    { title: 'ПІБ', dataIndex: 'name', align: 'left' },
    ...activeAttributes.map((attribute) => ({
      title: attribute.name,
      key: attribute.id,
      render: (_: unknown, person: ResponsiblePersonDto) =>
        person.attributeValues.find((entry) => entry.attributeId === attribute.id)?.value ?? '',
    })),
    {
      title: 'Стан',
      align: 'center',
      render: (_, person) => (person.isActive ? 'Активний' : <Tag aria-label="Неактивний запис">Неактивний</Tag>),
    },
    { title: 'Оновлено', align: 'center', render: (_, person) => dayjs(person.updatedAt).format('DD.MM.YYYY HH:mm') },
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
                { key: 'edit', label: 'Редагувати' },
                ...(person.isActive ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }] : []),
              ],
              onClick: ({ key }) => {
                if (key === 'edit') openPerson(person);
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
          <Button type="primary" onClick={() => openPerson(null)}>{copy.createLabel}</Button>
        </Flex>
      </Flex>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={[...(people.data ?? [])]}
        pagination={false}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.emptyMessage}>
              <Button onClick={() => openPerson(null)}>{copy.createLabel}</Button>
            </Empty>
          ),
        }}
      />
      <ResponsiblePersonModal
        key={personSession}
        open={personModal !== null}
        person={personModal?.person ?? null}
        attributes={activeAttributes}
        onClose={() => setPersonModal(null)}
      />
      <PersonAttributesModal open={attributesOpen} onClose={() => setAttributesOpen(false)} />
    </section>
  );
}
