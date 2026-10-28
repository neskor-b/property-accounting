import { Button, Card, Empty, Flex, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { Controller, useFieldArray, useFormContext } from 'react-hook-form';
import { InfoHint } from '../../../../renderer/lib/components';
import { useQueryFailureNotice } from '../../../../renderer/lib/notifications';
import { useReferenceOptions } from '../../../references';
import type { DocumentTypeCardValues } from '../../model/document-type-card-form';

/**
 * The «Маршрут статусів» section of the document type card form: steps in order, each step's
 * finality switched in its row, steps added from the status catalog. Saved with the card.
 */
export function DocumentTypeStatusRoute() {
  const { control, formState } = useFormContext<DocumentTypeCardValues>();
  const { fields, append, remove, move } = useFieldArray({ control, name: 'steps' });
  const statuses = useReferenceOptions('STATUS');
  const [statusToAdd, setStatusToAdd] = useState<string | null>(null);

  useQueryFailureNotice(statuses.error, {
    key: 'document-type-status-options-error',
    message: 'Не вдалося завантажити довідник статусів',
  });

  const usedIds = new Set(fields.map((step) => step.statusId));
  const addable = (statuses.data ?? []).filter(
    (status) => status.isActive && !usedIds.has(status.id),
  );
  const routeError = formState.errors.steps?.message ?? formState.errors.steps?.root?.message;

  const columns: ColumnsType<(typeof fields)[number]> = [
    { title: 'Крок', render: (_, __, index) => index + 1 },
    {
      title: 'Статус',
      render: (_, record) => (
        <Space>
          {record.statusName}
          {record.statusIsActive ? null : (
            <Tag aria-label="Статус деактивовано в довіднику">Неактивний</Tag>
          )}
        </Space>
      ),
    },
    {
      title: 'Завершальний',
      render: (_, record, index) => (
        <Controller
          name={`steps.${index}.isFinal`}
          control={control}
          render={({ field }) => (
            <Switch
              aria-label={`Завершальний «${record.statusName}»`}
              checked={field.value}
              onChange={field.onChange}
            />
          )}
        />
      ),
    },
    {
      title: 'Порядок',
      render: (_, __, index) => (
        <Space>
          <Button type="link" disabled={index === 0} onClick={() => move(index, index - 1)}>
            Вгору
          </Button>
          <Button
            type="link"
            disabled={index === fields.length - 1}
            onClick={() => move(index, index + 1)}
          >
            Вниз
          </Button>
          <Button type="link" danger onClick={() => remove(index)}>
            Прибрати
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title={
        <Flex align="center" gap={6}>
          Маршрут статусів
          <InfoHint text="Порядок, у якому документ цього типу проходить статуси. Рівно один крок позначається завершальним — за ним фільтр списку відрізняє закриті документи від незакритих." />
        </Flex>
      }
    >
      <Flex vertical gap={16}>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={fields}
          pagination={false}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Маршрут статусів не налаштовано. Тип документа без жодного статусу зберегти не можна."
              />
            ),
          }}
        />
        {routeError ? <Typography.Text type="danger">{routeError}</Typography.Text> : null}
        <Flex gap="small" align="center">
          <Select
            style={{ minWidth: 240 }}
            placeholder="Додати статус"
            loading={statuses.isLoading}
            disabled={statuses.isError}
            value={statusToAdd}
            onChange={(value: string) => setStatusToAdd(value)}
            options={addable.map((status) => ({ value: status.id, label: status.name }))}
            notFoundContent="Активних статусів поза маршрутом немає"
          />
          <Button
            disabled={statusToAdd === null}
            onClick={() => {
              const status = (statuses.data ?? []).find((entry) => entry.id === statusToAdd);
              if (!status) return;
              append({
                statusId: status.id,
                statusName: status.name,
                statusIsActive: status.isActive,
                isFinal: false,
              });
              setStatusToAdd(null);
            }}
          >
            Додати крок
          </Button>
        </Flex>
        {statuses.isSuccess && (statuses.data ?? []).length === 0 ? (
          <Typography.Text type="secondary">
            Статусів у довіднику ще немає — створіть їх на вкладці «Статуси» екрана налаштувань.
          </Typography.Text>
        ) : null}
      </Flex>
    </Card>
  );
}
