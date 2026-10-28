import { getRouteApi } from '@tanstack/react-router';
import { Button, Flex, Popconfirm } from 'antd';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { ReferenceDeleteButton } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
  useOperationTypes,
} from '../../api/operation-type-api';
import { operationTypeDeactivateConfirm } from '../../lib/deactivate-confirm';
import { OperationTypeBasisDocumentsForm } from '../../ui/OperationTypeBasisDocumentsForm';
import { OperationTypeMechanism } from '../../ui/OperationTypeMechanism';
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

  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'operation-types' }}
      title={operationType ? operationType.name : 'Тип операції'}
      subtitle="Картка типу операції, механізм і документи-підстави"
      actions={
        operationType ? (
          <>
            {operationType.isActive ? (
              <Popconfirm
                title={`Деактивувати «${operationType.name}»?`}
                description={operationTypeDeactivateConfirm}
                okText="Деактивувати"
                cancelText="Скасувати"
                onConfirm={() =>
                  void deactivation
                    .mutateAsync(operationType.id)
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
              record={operationType}
              onDeleted={async () => {
                await invalidateOperationTypes();
                await navigate({ to: '/settings', search: { tab: 'operation-types' } });
              }}
            />
          </>
        ) : null
      }
    >
      <QueryState
        query={{ data: operationType, isLoading: catalog.isLoading, isError: catalog.isError }}
        loading="Завантаження типу операції…"
        failed="Не вдалося завантажити тип операції"
        missing="Тип операції не знайдено"
      >
        {(type) => (
          <Flex vertical gap="large" style={{ width: '100%' }}>
            <OperationTypeNameForm operationType={type} />
            <OperationTypeMechanism primitive={type.primitive} />
            <OperationTypeBasisDocumentsForm operationType={type} />
            <OperationTypeUsage operationTypeId={type.id} />
          </Flex>
        )}
      </QueryState>
    </Page>
  );
}
