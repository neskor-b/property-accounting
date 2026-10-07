import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import { Page, QueryState } from '../../../../renderer/lib/components';
import { useDocumentTypes } from '../../api/document-type-api';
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

  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;

  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'document-types' }}
      title={documentType ? documentType.name : 'Тип документа'}
      subtitle="Картка типу документа, його рух і обов’язкові поля"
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
