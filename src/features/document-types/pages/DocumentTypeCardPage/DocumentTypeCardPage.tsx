import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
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

  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;
  if (catalog.isLoading || catalog.isError || !documentType) {
    return (
      <Page backTo="/settings" backSearch={{ tab: 'document-types' }} title="Тип документа" subtitle="Картка типу документа, його рух і обов’язкові поля">
        {catalog.isLoading ? <LoadingState description="Завантаження типу документа…" /> : null}
        {catalog.isError ? <AlertState description="Не вдалося завантажити тип документа" /> : null}
        {!catalog.isLoading && !catalog.isError && !documentType ? (
          <EmptyState description="Тип документа не знайдено" />
        ) : null}
      </Page>
    );
  }

  return (
    <Page backTo="/settings" backSearch={{ tab: 'document-types' }} title={documentType.name} subtitle="Картка типу документа, його рух і обов’язкові поля">
      {/* Налаштування читаються рядками, а не на всю ширину вікна. */}
      <Flex vertical gap="large" style={{ maxWidth: 960 }}>
        <DocumentTypeNameForm documentType={documentType} />
        <DocumentTypeMovementSwitch documentType={documentType} />
        <DocumentTypeRequirementsForm documentType={documentType} />
        <DocumentTypeStatusRoute documentTypeId={documentType.id} />
      </Flex>
    </Page>
  );
}
