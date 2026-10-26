import { getRouteApi } from '@tanstack/react-router';
import { Button, Flex, Popconfirm } from 'antd';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { ReferenceDeleteButton } from '../../../references';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import {
  useDeactivateDocumentType,
  useDocumentTypes,
  useInvalidateDocumentTypes,
} from '../../api/document-type-api';
import { documentTypeDeactivateConfirm } from '../../lib/deactivate-confirm';
import { DocumentTypeMovementSwitch } from '../../ui/DocumentTypeMovementSwitch';
import { DocumentTypeNameForm } from '../../ui/DocumentTypeNameForm';
import { DocumentTypeRequirementsForm } from '../../ui/DocumentTypeRequirementsForm';
import { DocumentTypeStatusRoute } from '../../ui/DocumentTypeStatusRoute';

const documentTypeCardRoute = getRouteApi('/document-types/$documentTypeId');

export function DocumentTypeCardPage() {
  const { documentTypeId } = documentTypeCardRoute.useParams();
  // The same cached list the settings table reads: the configuration is dozens of rows,
  // and a separate channel for reading one type would give a second path to the same data.
  const catalog = useDocumentTypes(true);
  const navigate = documentTypeCardRoute.useNavigate();
  const invalidateDocumentTypes = useInvalidateDocumentTypes();
  const toastFailure = useFailureToast();
  const deactivation = useDeactivateDocumentType();

  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;

  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'document-types' }}
      title={documentType ? documentType.name : 'Тип документа'}
      subtitle="Картка типу документа, його рух і обов’язкові поля"
      actions={
        documentType ? (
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
        ) : null
      }
    >
      <QueryState
        query={{ data: documentType, isLoading: catalog.isLoading, isError: catalog.isError }}
        loading="Завантаження типу документа…"
        failed="Не вдалося завантажити тип документа"
        missing="Тип документа не знайдено"
      >
        {(type) => (
          <Flex vertical gap="large" style={{ width: '100%' }}>
            <DocumentTypeNameForm documentType={type} />
            <DocumentTypeMovementSwitch documentType={type} />
            <DocumentTypeRequirementsForm documentType={type} />
            <DocumentTypeStatusRoute documentTypeId={type.id} />
          </Flex>
        )}
      </QueryState>
    </Page>
  );
}
