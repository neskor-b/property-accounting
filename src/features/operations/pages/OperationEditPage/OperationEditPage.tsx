import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert } from 'antd';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { operationFormValuesFromCard } from '../../model/operation-form-values';
import { operationPostRequest } from '../../model/operation-post-request';
import { useOperationEditor } from '../../model/useOperationEditor';
import { useOperationCardQuery } from '../../api/operation-api';
import { useCommissionOffer } from '../../ui/CommissionOffer';
import { OperationForm } from '../../ui/OperationForm';

const operationEditRoute = getRouteApi('/operations/$operationId/edit');

export function OperationEditPage() {
  const { operationId } = operationEditRoute.useParams();
  const card = useOperationCardQuery(operationId);
  const editor = useOperationEditor({ operationId });
  const offerCommission = useCommissionOffer();

  return (
    <Page
      backTo="/operations/$operationId" backParams={{ operationId }}
      title="Редагування операції"
      subtitle="Редагування існуючої операції, її полів, типу й руху"
    >
      <QueryState
        query={card}
        loading="Завантаження картки операції…"
        failed="Не вдалося завантажити картку операції"
        missing="Операцію не знайдено"
      >
        {(operation) =>
          // Правило «змінити можна лише чернетку» живе поки що в рендерері (див. розділ
          // «Свідоме відхилення від специфікації» плану й запис у todo.md): бекенд усе ще
          // приймає `update` для проведеної операції, тому маршрут закриває екран, а не канал.
          operation.state === 'POSTED' ? (
            <Alert
              type="info"
              showIcon
              title="Проведену операцію не редагують"
              description={
                <>
                  Змінити можна лише чернетку. Помилково проведену операцію виправляють видаленням і
                  створенням наново.{' '}
                  <Link to="/operations/$operationId" params={{ operationId }}>
                    Повернутись до картки операції
                  </Link>
                </>
              }
            />
          ) : (
            <OperationForm
              mode="edit"
              currentType={{ id: operation.operationTypeId, primitive: operation.primitive }}
              defaultValues={operationFormValuesFromCard(operation)}
              isSaving={editor.isSaving}
              onSaveDraft={(values, primitive) =>
                editor.saveDraft(operationPostRequest(values, primitive, 'DRAFT'), operation)
              }
              onSaveAndPost={async (values, primitive) =>
                offerCommission(
                  await editor.saveAndPost(operationPostRequest(values, primitive, 'POSTED'), operation),
                )
              }
            />
          )
        }
      </QueryState>
    </Page>
  );
}
