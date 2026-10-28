import { useNavigate } from '@tanstack/react-router';
import { Button, Popconfirm } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { ReferenceDeleteButton } from '../../../references';
import { useDeactivateDocumentType, useInvalidateDocumentTypes } from '../../api/document-type-api';
import { documentTypeDeactivateConfirm } from '../../lib/deactivate-confirm';

/**
 * «Деактивувати» (an active type only) and «Видалити» for the document type card header, each
 * behind its confirmation; a deleted type returns to the settings tab.
 */
export function DocumentTypeRecordActions({
  documentType,
}: {
  readonly documentType: DocumentTypeDto;
}) {
  const navigate = useNavigate();
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateDocumentType();
  const invalidateDocumentTypes = useInvalidateDocumentTypes();
  return (
    <>
      {documentType.isActive ? (
        <Popconfirm
          title={`Деактивувати «${documentType.name}»?`}
          description={documentTypeDeactivateConfirm}
          okText="Деактивувати"
          cancelText="Скасувати"
          onConfirm={() =>
            void deactivation
              .mutateAsync({ documentTypeId: documentType.id })
              .catch(toastFailure('Не вдалося деактивувати тип документа'))
          }
        >
          <Button danger loading={deactivation.isPending}>
            Деактивувати
          </Button>
        </Popconfirm>
      ) : null}
      <ReferenceDeleteButton
        kind="DOCUMENT_TYPE"
        record={documentType}
        onDeleted={async () => {
          await invalidateDocumentTypes();
          await navigate({ to: '/settings', search: { tab: 'document-types' } });
        }}
      />
    </>
  );
}
