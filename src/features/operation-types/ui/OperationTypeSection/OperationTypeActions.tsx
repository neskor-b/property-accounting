import { Button, Dropdown, Popconfirm } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import { useNavigate } from '@tanstack/react-router';
import { type ReactElement, useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useReferenceDeleteItem } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
} from '../../api/operation-type-api';
import { operationTypeDeactivateConfirm } from '../../lib/deactivate-confirm';

/**
 * The «⋯» menu of one operation type row: open the card, deactivate (active types) and delete
 * (unused types), which this component confirms and performs itself.
 */
export function OperationTypeActions({
  operationType,
}: {
  readonly operationType: OperationTypeDto;
}): ReactElement {
  const navigate = useNavigate();
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateOperationType();
  const deletion = useReferenceDeleteItem({
    kind: 'OPERATION_TYPE',
    record: operationType,
    onDeleted: useInvalidateOperationTypes(),
  });
  const [isConfirming, setIsConfirming] = useState(false);

  return (
    <Popconfirm
      open={isConfirming}
      title={`Деактивувати «${operationType.name}»?`}
      description={operationTypeDeactivateConfirm}
      okText="Деактивувати"
      cancelText="Скасувати"
      onConfirm={() =>
        void deactivation
          .mutateAsync(operationType.id)
          .then(() => setIsConfirming(false))
          .catch(toastFailure('Не вдалося деактивувати тип операції'))
      }
      onCancel={() => setIsConfirming(false)}
    >
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'open', label: 'Відкрити' },
            ...(operationType.isActive
              ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
              : []),
            { type: 'divider' },
            deletion.item,
          ],
          onClick: ({ key }) => {
            if (key === 'open') {
              void navigate({
                to: '/operation-types/$operationTypeId',
                params: { operationTypeId: operationType.id },
              });
            }
            if (key === 'deactivate') setIsConfirming(true);
            if (key === 'delete') deletion.confirm();
          },
        }}
      >
        <Button
          type="text"
          icon={<MoreOutlined />}
          aria-label={`Дії для ${operationType.name}`}
          loading={deactivation.isPending || deletion.isDeleting}
        />
      </Dropdown>
    </Popconfirm>
  );
}
