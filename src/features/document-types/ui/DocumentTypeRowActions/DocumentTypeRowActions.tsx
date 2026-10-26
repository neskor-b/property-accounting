import { MoreOutlined } from '@ant-design/icons';
import { Button, Dropdown, Popconfirm } from 'antd';
import { useState } from 'react';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { useReferenceDeleteItem } from '../../../references';
import { documentTypeDeactivateConfirm } from '../../lib/deactivate-confirm';
import { useDeactivateDocumentType, useInvalidateDocumentTypes } from '../../api/document-type-api';

/** The «Дії» menu of one document type row: deactivate (active types) and delete (unused types). */
export function DocumentTypeRowActions({
  documentType,
}: {
  readonly documentType: DocumentTypeDto;
}) {
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateDocumentType();
  const deletion = useReferenceDeleteItem({
    kind: 'DOCUMENT_TYPE',
    record: documentType,
    onDeleted: useInvalidateDocumentTypes(),
  });
  const [isConfirmingDeactivation, setConfirmingDeactivation] = useState(false);

  return (
    <Popconfirm
      open={isConfirmingDeactivation}
      title={`Деактивувати «${documentType.name}»?`}
      description={documentTypeDeactivateConfirm}
      okText="Деактивувати"
      cancelText="Скасувати"
      onConfirm={() =>
        void deactivation
          .mutateAsync({ documentTypeId: documentType.id })
          .then(() => setConfirmingDeactivation(false))
          .catch(toastFailure('Не вдалося деактивувати тип документа'))
      }
      onCancel={() => setConfirmingDeactivation(false)}
    >
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            ...(documentType.isActive
              ? [
                  { key: 'deactivate', label: 'Деактивувати', danger: true },
                  { type: 'divider' as const },
                ]
              : []),
            deletion.item,
          ],
          onClick: ({ key }) => {
            if (key === 'deactivate') setConfirmingDeactivation(true);
            if (key === 'delete') deletion.confirm();
          },
        }}
      >
        <Button
          type="text"
          icon={<MoreOutlined />}
          aria-label={`Дії для ${documentType.name}`}
          loading={deactivation.isPending || deletion.isDeleting}
        />
      </Dropdown>
    </Popconfirm>
  );
}
