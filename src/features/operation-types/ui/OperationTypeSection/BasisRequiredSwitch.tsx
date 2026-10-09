import { Switch } from 'antd';
import type { ReactElement } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useSetBasisDocumentRequired } from '../../api/operation-type-api';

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
  const basisRequired = useSetBasisDocumentRequired();

  return (
    <Switch
      size="small"
      checked={operationType.basisDocumentRequired}
      disabled={!operationType.isActive}
      loading={basisRequired.isPending}
      onChange={(required) =>
        void basisRequired
          .mutateAsync({ operationTypeId: operationType.id, required })
          .catch(toastFailure('Не вдалося змінити обовʼязковість підстави'))
      }
    />
  );
}
