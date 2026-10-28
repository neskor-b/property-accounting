import { Switch } from 'antd';
import type { ReactElement } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useSetBasisDocuments } from '../../api/operation-type-api';

/**
 * Table cell switch for whether an operation type demands a basis document.
 * Owns its mutation, so the loading state belongs to this row alone.
 */
export function BasisRequiredSwitch({
  operationType,
}: {
  readonly operationType: OperationTypeDto;
}): ReactElement {
  const toastFailure = useFailureToast();
  const setBasisDocuments = useSetBasisDocuments();

  return (
    <Switch
      size="small"
      checked={operationType.basisDocuments.some((rule) => rule.required)}
      disabled={!operationType.isActive}
      loading={setBasisDocuments.isPending}
      onChange={(required) =>
        void setBasisDocuments
          .mutateAsync({
            operationTypeId: operationType.id,
            basisDocuments: operationType.basisDocuments.map((rule) => ({
              documentTypeId: rule.documentTypeId,
              required,
            })),
          })
          .catch(toastFailure('Не вдалося змінити обовʼязковість підстави'))
      }
    />
  );
}
