import { MoreOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Dropdown, Popconfirm } from 'antd';
import { useState } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { ReferenceDto, ReferenceKind } from '../../../../shared/references/contract';
import { useDeactivateReference } from '../../api/reference-api';
import { referenceCopy } from '../../lib/reference-copy';
import { useReferenceDeleteItem } from '../../model/use-reference-delete-item';

type ReferenceRowActionsProps = {
  readonly kind: ReferenceKind;
  readonly record: ReferenceDto;
  readonly onRename: () => void;
};

/** The «Дії» menu of one catalog row: rename, deactivate (active records) and delete. */
export function ReferenceRowActions({ kind, record, onRename }: ReferenceRowActionsProps) {
  const { notification } = AntdApp.useApp();
  const deactivation = useDeactivateReference(kind);
  const deletion = useReferenceDeleteItem({ kind, record });
  const [isConfirmingDeactivation, setConfirmingDeactivation] = useState(false);

  async function deactivate(): Promise<void> {
    try {
      await deactivation.mutateAsync(record.id);
      setConfirmingDeactivation(false);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  return (
    <Popconfirm
      open={isConfirmingDeactivation}
      title={`Деактивувати «${record.name}»?`}
      description={referenceCopy[kind].deactivateConfirm}
      okText="Деактивувати"
      cancelText="Скасувати"
      onConfirm={() => void deactivate()}
      onCancel={() => setConfirmingDeactivation(false)}
    >
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'rename', label: 'Перейменувати' },
            ...(record.isActive
              ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
              : []),
            { type: 'divider' },
            deletion.item,
          ],
          onClick: ({ key }) => {
            if (key === 'rename') onRename();
            if (key === 'deactivate') setConfirmingDeactivation(true);
            if (key === 'delete') deletion.confirm();
          },
        }}
      >
        <Button
          type="text"
          icon={<MoreOutlined />}
          aria-label={`Дії для ${record.name}`}
          loading={deactivation.isPending || deletion.isDeleting}
        />
      </Dropdown>
    </Popconfirm>
  );
}
