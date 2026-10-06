import {
  App as AntdApp,
  Button,
  Card,
  Empty,
  Flex,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { AlertState, InfoHint, LoadingState } from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useFailureToast, useQueryFailureNotice } from '../../../../renderer/lib/notifications';
import { useReferenceOptions } from '../../../references';
import {
  useDocumentTypeStatuses,
  useSetDocumentTypeStatusFinality,
  useSetDocumentTypeStatusRoute,
} from '../../api/document-type-api';

type DocumentTypeStatusRouteProps = {
  readonly documentTypeId: string;
};

type RouteStepValues = {
  statusId: string;
  statusName: string;
};

type RouteFormValues = {
  steps: RouteStepValues[];
};

export function DocumentTypeStatusRoute({ documentTypeId }: DocumentTypeStatusRouteProps) {
  const toastFailure = useFailureToast();
  const { notification } = AntdApp.useApp();
  const savedRoute = useDocumentTypeStatuses(documentTypeId, true);
  const statuses = useReferenceOptions('STATUS');
  const saveRoute = useSetDocumentTypeStatusRoute();
  const finality = useSetDocumentTypeStatusFinality();
  const [statusToAdd, setStatusToAdd] = useState<string | null>(null);

  useQueryFailureNotice(statuses.error, {
    key: 'document-type-status-options-error',
    message: 'Не вдалося завантажити довідник статусів',
  });

  const saved = savedRoute.data ?? [];
  const { control, handleSubmit } = useForm<RouteFormValues>({
    values: {
      steps: saved.map((step) => ({ statusId: step.statusId, statusName: step.statusName })),
    },
  });
  const { fields, append, remove, move } = useFieldArray({ control, name: 'steps' });

  if (savedRoute.isLoading) {
    return <LoadingState description="Завантаження маршруту статусів…" />;
  }
  if (savedRoute.isError) {
    return <AlertState description="Не вдалося завантажити маршрут статусів" />;
  }

  const savedStatusIds = new Set(saved.map((step) => step.statusId));
  const finalStatusIds = new Set(saved.filter((step) => step.isFinal).map((step) => step.statusId));
  const inactiveStatusIds = new Set(
    saved.filter((step) => !step.statusIsActive).map((step) => step.statusId),
  );
  const usedIds = new Set(fields.map((step) => step.statusId));
  const addable = (statuses.data ?? []).filter(
    (status) => status.isActive && !usedIds.has(status.id),
  );

  const columns: ColumnsType<(typeof fields)[number]> = [
    { title: 'Крок', render: (_, __, index) => index + 1 },
    {
      title: 'Статус',
      render: (_, record) => (
        <Space>
          {record.statusName}
          {inactiveStatusIds.has(record.statusId) ? (
            <Tag aria-label="Статус деактивовано в довіднику">Неактивний</Tag>
          ) : null}
        </Space>
      ),
    },
    {
      title: 'Завершальний',
      render: (_, record) => (
        <Switch
          checked={finalStatusIds.has(record.statusId)}
          disabled={!savedStatusIds.has(record.statusId)}
          loading={finality.isPending && finality.variables?.statusId === record.statusId}
          onChange={(isFinal) =>
            void finality
              .mutateAsync({ documentTypeId, statusId: record.statusId, isFinal })
              .catch(toastFailure('Не вдалося змінити завершальність статусу'))
          }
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

  async function submit(values: RouteFormValues): Promise<void> {
    try {
      await saveRoute.mutateAsync({
        documentTypeId,
        statusIds: values.steps.map((step) => step.statusId),
      });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося зберегти маршрут статусів'));
    }
  }

  return (
    <Card
      title={
        <Flex align="center" gap={6}>
          Маршрут статусів
          <InfoHint text="Порядок, у якому документ цього типу проходить статуси. Рівно один крок позначається завершальним — за ним фільтр списку відрізняє закриті документи від незакритих." />
        </Flex>
      }
    >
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
      <Flex gap="small" align="center" style={{ marginTop: 16 }}>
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
            append({ statusId: status.id, statusName: status.name });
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
      <Flex justify="space-between" align="center" style={{ marginTop: 16 }}>
        <Button
          type="primary"
          loading={saveRoute.isPending}
          disabled={fields.length === 0}
          onClick={() => void handleSubmit(submit)()}
        >
          Зберегти маршрут
        </Button>
        <Typography.Text type="secondary">
          Завершальність зберігається окремо й одразу — лише для кроків уже збереженого маршруту.
        </Typography.Text>
      </Flex>
    </Card>
  );
}
