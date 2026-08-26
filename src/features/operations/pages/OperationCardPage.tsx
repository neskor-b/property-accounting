import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Descriptions, Empty, Space, Spin, Tag } from 'antd';
import { PageTitle } from '../../../renderer/lib/components';
import { useOperationCardQuery } from '../api/operation-api';
import { holderLabel } from '../model/deletion-consequences';
import { OperationLinesTable } from '../ui/OperationLinesTable';

const operationCardRoute = getRouteApi('/operations/$operationId');

export function OperationCardPage() {
  const { operationId } = operationCardRoute.useParams();
  const card = useOperationCardQuery(operationId);

  if (card.isLoading) {
    return <Spin description="Завантаження картки операції…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку операції" />;
  }
  if (!card.data) {
    return <Empty description="Операцію не знайдено" />;
  }

  const operation = card.data;

  return (
    <section aria-labelledby="operation-card-title">
      <PageTitle id="operation-card-title" fallbackTo="/operations">
        {`${operation.operationTypeName} від ${operation.operationDate}`}
      </PageTitle>

      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Descriptions bordered column={2} size="small">
          <Descriptions.Item label="Дата операції">{operation.operationDate}</Descriptions.Item>
          <Descriptions.Item label="Тип операції">{operation.operationTypeName}</Descriptions.Item>
          <Descriptions.Item label="Стан">
            {operation.state === 'POSTED'
              ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
              : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>}
          </Descriptions.Item>
          <Descriptions.Item label="Редаговано">
            {operation.editedAt === null
              ? '—'
              : (
                <Tag color="blue" aria-label="Операцію редаговано">
                  {operation.editedAt.slice(0, 10)}
                </Tag>
              )}
          </Descriptions.Item>
          <Descriptions.Item label="Документ-підстава">
            {operation.documentId === null ? '—' : (
              <Link to="/documents/$documentId" params={{ documentId: operation.documentId }}>
                {`${operation.documentTypeName ?? 'Документ'} ${operation.documentNumber ?? 'без номера'}`}
              </Link>
            )}
          </Descriptions.Item>
          <Descriptions.Item label="Примітка">{operation.note ?? '—'}</Descriptions.Item>
          {/* Місце й особа власного екрана не мають (§8), тому лишаються текстом. */}
          <Descriptions.Item label="Джерело">
            {holderLabel(operation.sourceLocationName, operation.sourcePersonName)}
          </Descriptions.Item>
          <Descriptions.Item label="Отримувач">
            {holderLabel(operation.destinationLocationName, operation.destinationPersonName)}
          </Descriptions.Item>
        </Descriptions>

        <OperationLinesTable lines={operation.lines} primitive={operation.primitive} />
      </Space>
    </section>
  );
}
