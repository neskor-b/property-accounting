import { getRouteApi } from '@tanstack/react-router';
import { Alert, Empty, Spin } from 'antd';
import { PageTitle } from '../../../renderer/lib/components';
import { useOperationCardQuery } from '../api/operation-api';

const operationCardRoute = getRouteApi('/operations/$operationId');

/**
 * Заготовка задачі 13: доводить лише навігацію з журналу (заголовок картки —
 * тип операції з даних, отриманих за id з маршруту), без рядків, наслідків
 * для залишків чи дій видалення. Задача 14 замінює вміст під заголовком на
 * повну картку.
 */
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

  return (
    <PageTitle id="operation-card-title" fallbackTo="/operations">
      {`${card.data.operationTypeName} ${card.data.operationDate}`}
    </PageTitle>
  );
}
