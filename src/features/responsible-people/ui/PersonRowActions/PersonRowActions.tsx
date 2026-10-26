import { MoreOutlined } from '@ant-design/icons';
import { useNavigate } from '@tanstack/react-router';
import { App as AntdApp, Button, Dropdown, Popconfirm } from 'antd';
import { useState } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import type { ResponsiblePersonDto } from '../../../../shared/responsible-people/contract';
import { referenceCopy, useReferenceDeleteItem } from '../../../references';
import {
  useDeactivateResponsiblePerson,
  useInvalidateResponsiblePeople,
} from '../../api/responsible-people-api';

/** The «Дії» menu of one row of the people table: open, edit, deactivate (active people) and delete. */
export function PersonRowActions({ person }: { readonly person: ResponsiblePersonDto }) {
  const navigate = useNavigate();
  const { notification } = AntdApp.useApp();
  const deactivation = useDeactivateResponsiblePerson();
  const deletion = useReferenceDeleteItem({
    kind: 'RESPONSIBLE_PERSON',
    record: person,
    onDeleted: useInvalidateResponsiblePeople(),
  });
  const [isConfirmingDeactivation, setConfirmingDeactivation] = useState(false);

  async function deactivate(): Promise<void> {
    try {
      await deactivation.mutateAsync(person.id);
      setConfirmingDeactivation(false);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося деактивувати довідниковий запис'));
    }
  }

  return (
    <Popconfirm
      open={isConfirmingDeactivation}
      title={`Деактивувати «${person.name}»?`}
      description={referenceCopy.RESPONSIBLE_PERSON.deactivateConfirm}
      okText="Деактивувати"
      cancelText="Скасувати"
      onConfirm={() => void deactivate()}
      onCancel={() => setConfirmingDeactivation(false)}
    >
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'open', label: 'Відкрити' },
            { key: 'edit', label: 'Редагувати' },
            ...(person.isActive
              ? [{ key: 'deactivate', label: 'Деактивувати', danger: true }]
              : []),
            { type: 'divider' },
            deletion.item,
          ],
          onClick: ({ key }) => {
            if (key === 'open') {
              void navigate({ to: '/settings/people/$personId', params: { personId: person.id } });
            }
            if (key === 'edit') {
              void navigate({
                to: '/settings/people/$personId',
                params: { personId: person.id },
                search: { mode: 'edit' },
              });
            }
            if (key === 'deactivate') setConfirmingDeactivation(true);
            if (key === 'delete') deletion.confirm();
          },
        }}
      >
        <Button
          type="text"
          icon={<MoreOutlined />}
          aria-label={`Дії для ${person.name}`}
          loading={deactivation.isPending || deletion.isDeleting}
        />
      </Dropdown>
    </Popconfirm>
  );
}
