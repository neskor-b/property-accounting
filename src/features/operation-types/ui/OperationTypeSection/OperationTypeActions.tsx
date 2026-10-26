import { Button, Dropdown, Popconfirm } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import { type ReactElement, useState } from 'react';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useReferenceDeleteItem } from '../../../references';
import {
  useDeactivateOperationType,
  useInvalidateOperationTypes,
} from '../../api/operation-type-api';

/**
 * Row actions menu of an operation type: rename (delegated to `onRename`), deactivation and
 * deletion of an unused type, which this component confirms and performs itself.
 */
export function OperationTypeActions({
  operationType,
  onRename,
}: {
  readonly operationType: OperationTypeDto;
  readonly onRename: () => void;
}): ReactElement {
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
      description={
        'Деактивований тип не пропонується в майстрі операції. Повернути його активним ' +
        'не можна — доведеться створити тип наново.'
      }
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
            { key: 'rename', label: 'Перейменувати' },
            ...(operationType.isActive
              ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
              : []),
            { type: 'divider' },
            deletion.item,
          ],
          onClick: ({ key }) => {
            if (key === 'rename') onRename();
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
