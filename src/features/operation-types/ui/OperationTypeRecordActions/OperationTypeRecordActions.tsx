import { useNavigate } from '@tanstack/react-router';
import { Button, Popconfirm } from 'antd';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { ReferenceDeleteButton } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
} from '../../api/operation-type-api';
import { operationTypeDeactivateConfirm } from '../../lib/deactivate-confirm';

/**
 * «Деактивувати» (an active type only) and «Видалити» for the operation type card header, each
 * behind its confirmation; a deleted type returns to the settings tab.
 */
export function OperationTypeRecordActions({
  operationType,
}: {
  readonly operationType: OperationTypeDto;
}) {
  const navigate = useNavigate();
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateOperationType();
  const invalidateOperationTypes = useInvalidateOperationTypes();
  return (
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
  );
}
