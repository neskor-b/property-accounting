import { getRouteApi } from '@tanstack/react-router';
import { Button, Flex, Popconfirm, Tag } from 'antd';
import { DangerZone, Page, QueryState } from '../../../../renderer/lib/components';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { primitiveWithGroup } from '../../../../renderer/lib/primitive-label';
import { ReferenceDeleteButton } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
  useOperationTypes,
} from '../../api/operation-type-api';
import { operationTypeDeactivateConfirm } from '../../lib/deactivate-confirm';
import { OperationTypeBasisSection } from '../../ui/OperationTypeBasisDocumentsForm';
import { OperationTypeNameForm } from '../../ui/OperationTypeNameForm';
import { OperationTypeUsage } from '../../ui/OperationTypeUsage';
import styles from './OperationTypeCardPage.module.css';

const operationTypeCardRoute = getRouteApi('/operation-types/$operationTypeId');

/** The operation type card (§5.1.1): basis list beside the type's name, mechanism and usage. */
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
      subtitle={
        operationType ? (
          <>
            <span>Картка типу операції · {primitiveWithGroup(operationType.primitive)}</span>
            {operationType.isActive ? (
              <Tag color="green">Активний</Tag>
            ) : (
              <Tag aria-label="Неактивний тип">Неактивний</Tag>
            )}
          </>
        ) : (
          'Картка типу операції'
        )
      }
    >
      <QueryState
        query={{ data: operationType, isLoading: catalog.isLoading, isError: catalog.isError }}
        loading="Завантаження типу операції…"
        failed="Не вдалося завантажити типи операцій"
        missing="Тип операції не знайдено"
      >
        {(type) => (
          <div className={styles.layout}>
            <div className={styles.columns}>
              <OperationTypeBasisSection key={type.id} operationType={type} />
              <aside className={styles.aside} aria-label="Відомості про тип">
                <OperationTypeNameForm operationType={type} />
                <OperationTypeUsage operationTypeId={type.id} />
                <DangerZone
                  title="Керування типом"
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
              </aside>
            </div>
          </div>
        )}
      </QueryState>
    </Page>
  );
}
