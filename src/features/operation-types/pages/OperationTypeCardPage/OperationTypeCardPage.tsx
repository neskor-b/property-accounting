import { getRouteApi } from '@tanstack/react-router';
import { Button, Card, Flex, Popconfirm } from 'antd';
import { DangerZone, Page, QueryState } from '../../../../renderer/lib/components';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { ReferenceDeleteButton } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
  useOperationTypes,
} from '../../api/operation-type-api';
import { operationTypeDeactivateConfirm } from '../../lib/deactivate-confirm';
import {
  OperationTypeBasisDocumentsForm,
  OperationTypeBasisActions,
  OperationTypeBasisSection,
} from '../../ui/OperationTypeBasisDocumentsForm';
import { OperationTypeNameForm } from '../../ui/OperationTypeNameForm';
import { OperationTypeUsage } from '../../ui/OperationTypeUsage';

const operationTypeCardRoute = getRouteApi('/operation-types/$operationTypeId');

/** The operation type card (§5.1.1): name, mechanism, basis list and usage of one type. */
export function OperationTypeCardPage() {
  const { operationTypeId } = operationTypeCardRoute.useParams();
  // The same cached list the settings table reads, as on the document type card.
  const catalog = useOperationTypes(true);
  const navigate = operationTypeCardRoute.useNavigate();
  const invalidateOperationTypes = useInvalidateOperationTypes();
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateOperationType();

  const operationType = catalog.data?.find((type) => type.id === operationTypeId) ?? null;

  const content = (
    <Page
      stickyHeader
      backTo="/settings"
      backSearch={{ tab: 'operation-types' }}
      title={operationType ? operationType.name : 'Тип операції'}
      subtitle="Картка типу операції"
      actions={operationType ? <OperationTypeBasisActions /> : null}
    >
      <QueryState
        query={{ data: operationType, isLoading: catalog.isLoading, isError: catalog.isError }}
        loading="Завантаження типу операції…"
        failed="Не вдалося завантажити типи операцій"
        missing="Тип операції не знайдено"
      >
        {(type) => (
          <Flex vertical gap={24} style={{ width: '100%', maxWidth: 900, margin: '0 auto' }}>
            <OperationTypeNameForm operationType={type} />
            <OperationTypeBasisSection />
            <OperationTypeUsage operationTypeId={type.id} />
            <Card>
              <DangerZone
                title="Керування типом операції"
                description="Деактивація прибирає тип із нових операцій. Видалення можливе лише без використання."
                action={
                  <Flex gap={8} wrap>
                    {type.isActive ? (
                      <Popconfirm
                        title={`Деактивувати «${type.name}»?`}
                        description={operationTypeDeactivateConfirm}
                        okText="Деактивувати"
                        cancelText="Скасувати"
                        onConfirm={() =>
                          void deactivation
                            .mutateAsync(type.id)
                            .catch(toastFailure('Не вдалося деактивувати тип операції'))
                        }
                      >
                        <Button danger loading={deactivation.isPending}>
                          Деактивувати
                        </Button>
                      </Popconfirm>
                    ) : null}
                    <ReferenceDeleteButton
                      kind="OPERATION_TYPE"
                      record={type}
                      onDeleted={async () => {
                        await invalidateOperationTypes();
                        await navigate({ to: '/settings', search: { tab: 'operation-types' } });
                      }}
                    />
                  </Flex>
                }
              />
            </Card>
          </Flex>
        )}
      </QueryState>
    </Page>
  );
  return operationType ? (
    <OperationTypeBasisDocumentsForm operationType={operationType}>
      {content}
    </OperationTypeBasisDocumentsForm>
  ) : (
    content
  );
}
