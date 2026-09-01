import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import {
  AlertState,
  EmptyState,
  LoadingState,
  PageTitle,
} from '../../../../renderer/lib/components';
import { useDocumentTypes } from '../../api/document-type-api';
import { DocumentTypeMovementSwitch } from '../../ui/DocumentTypeMovementSwitch';
import { DocumentTypeNameForm } from '../../ui/DocumentTypeNameForm';
import { DocumentTypeRequirementsForm } from '../../ui/DocumentTypeRequirementsForm';
import { DocumentTypeStatusRoute } from '../../ui/DocumentTypeStatusRoute';

const documentTypeCardRoute = getRouteApi('/document-types/$documentTypeId');

export function DocumentTypeCardPage() {
  const { documentTypeId } = documentTypeCardRoute.useParams();
  // Той самий кешований перелік, що читає таблиця налаштувань: конфігурація — десятки рядків,
  // і окремий канал читання одного типу дав би другий шлях до тих самих даних.
  const catalog = useDocumentTypes(true);

  if (catalog.isLoading) {
    return <LoadingState description="Завантаження типу документа…" />;
  }
  if (catalog.isError) {
    return <AlertState description="Не вдалося завантажити тип документа" />;
  }

  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;
  if (!documentType) {
    return <EmptyState description="Тип документа не знайдено" />;
  }

  return (
    <section aria-labelledby="document-type-card-title">
      <PageTitle id="document-type-card-title" fallbackTo="/settings">
        {documentType.name}
      </PageTitle>
      <Flex vertical gap="large">
        <DocumentTypeNameForm documentType={documentType} />
        <DocumentTypeMovementSwitch documentType={documentType} />
        <DocumentTypeRequirementsForm documentType={documentType} />
        <DocumentTypeStatusRoute documentTypeId={documentType.id} />
      </Flex>
    </section>
  );
}
