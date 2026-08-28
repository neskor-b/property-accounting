import {
  Alert,
  Card,
  Descriptions,
  Flex,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
  theme,
} from 'antd';
import type { useDocumentCardQuery } from '../../api/document-api';
import { useDocumentSignedMutation, useDocumentStatusMutation } from '../../api/document-api';
import { useDocumentTypeStatuses } from '../../../document-types';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { sortedStatusRoute } from '../../model/document-status-route';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentSummaryProps {
  document: DocumentCardData;
}

function mutationErrorMessage(error: Error | null, fallbackMessage: string): string | null {
  if (!error) {
    return null;
  }

  return error instanceof RendererError ? error.message : fallbackMessage;
}

export function DocumentSummary({ document }: DocumentSummaryProps) {
  const { token } = theme.useToken();
  const statuses = useDocumentTypeStatuses(document.documentTypeId);
  const setStatus = useDocumentStatusMutation(document.id);
  const setSigned = useDocumentSignedMutation(document.id);

  const routeStatuses = sortedStatusRoute(statuses.data ?? []);
  const currentStatus = routeStatuses.find((status) => status.statusId === document.statusId);

  return (
    <Card
      variant="outlined"
      style={{ boxShadow: token.boxShadowTertiary }}
      aria-label="Коротка інформація про документ"
    >
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2, lg: 4 }}
        items={[
          {
            key: 'documentDate',
            label: 'Дата документа',
            children: document.documentDate ?? '—',
          },
          {
            key: 'register',
            label: 'Журнал реєстрації',
            children: document.registerName ?? '—',
          },
          {
            key: 'registerEntry',
            label: 'Номер запису',
            children: document.registerEntryNumber ?? '—',
          },
          {
            key: 'registeredOn',
            label: 'Дата реєстрації',
            children: document.registeredOn ?? '—',
          },
          {
            key: 'note',
            label: 'Примітка',
            span: 'filled',
            children: document.note ?? '—',
          },
        ]}
      />

      <Flex
        justify="space-between"
        align="flex-start"
        gap="large"
        wrap
        style={{
          marginTop: token.marginLG,
          paddingTop: token.padding,
          borderTop: `${token.lineWidth}px ${token.lineType} ${token.colorSplit}`,
        }}
      >
        <Flex vertical gap="small" style={{ minWidth: 280, flex: '1 1 360px' }}>
          <Typography.Text type="secondary">Статус документа</Typography.Text>

          <Flex align="center" gap="small" wrap>
            <Select
              aria-label="Статус документа"
              style={{ minWidth: 260 }}
              loading={statuses.isLoading || setStatus.isPending}
              disabled={statuses.isError || routeStatuses.length === 0}
              value={document.statusId}
              onChange={(statusId: string) => setStatus.mutate(statusId)}
              options={routeStatuses.map((status) => ({
                value: status.statusId,
                label: status.statusName,
              }))}
              optionRender={(option) => {
                const status = routeStatuses.find((item) => item.statusId === option.value);

                return (
                  <Flex justify="space-between" align="center" gap="small">
                    <span>{option.label}</span>
                    {status?.isFinal ? <Tag>Завершальний</Tag> : null}
                  </Flex>
                );
              }}
            />

            {currentStatus?.isFinal ? <Tag color="success">Завершальний</Tag> : null}
          </Flex>

          {statuses.isError ? (
            <Typography.Text type="danger">
              {statuses.error?.message ?? 'Не вдалося завантажити статуси типу документа'}
            </Typography.Text>
          ) : routeStatuses.length === 0 && !statuses.isLoading ? (
            <Typography.Text type="secondary">
              Для цього типу документа статуси не налаштовано
            </Typography.Text>
          ) : null}

          {setStatus.error ? (
            <Alert
              type="error"
              showIcon
              title={mutationErrorMessage(setStatus.error, 'Не вдалося змінити статус документа')}
            />
          ) : null}
        </Flex>

        <Flex vertical gap="small" style={{ minWidth: 240, flex: '0 1 320px' }}>
          <Typography.Text type="secondary">Підписання</Typography.Text>

          <Space size="small" wrap>
            <Switch
              aria-label="Підписано"
              loading={setSigned.isPending}
              checked={document.isSigned}
              onChange={(checked: boolean) => setSigned.mutate(checked)}
            />

            {document.isSigned ? (
              <Tag color="success">Підписано</Tag>
            ) : (
              <Tag>Підписи не зібрано</Tag>
            )}
          </Space>

          {setSigned.error ? (
            <Alert
              type="error"
              showIcon
              title={mutationErrorMessage(setSigned.error, 'Не вдалося змінити ознаку «підписано»')}
            />
          ) : null}
        </Flex>
      </Flex>
    </Card>
  );
}
