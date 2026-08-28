import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import { AlertState, EmptyState, LoadingState, PageTitle } from '../../../renderer/lib/components';
import { useDocumentCardQuery } from '../api/document-api';
import { DocumentCardTabs } from '../ui/DocumentCardTabs/DocumentCardTabs';
import { DocumentSummary } from '../ui/DocumentSummary';

const documentCardRoute = getRouteApi('/documents/$documentId');

export function DocumentCardPage() {
  const { documentId } = documentCardRoute.useParams();
  const card = useDocumentCardQuery(documentId);

  if (card.isLoading) {
    return <LoadingState description="Завантаження картки документа…" />;
  }

  if (card.isError) {
    return <AlertState description="Не вдалося завантажити картку документа" />;
  }

  if (!card.data) {
    return <EmptyState description="Документ не знайдено" />;
  }

  const document = card.data;

  return (
    <section aria-labelledby="document-card-title">
      <PageTitle id="document-card-title" fallbackTo="/documents">
        {`${document.documentTypeName} ${document.number ?? ''}`.trim()}
      </PageTitle>

      <Flex vertical gap="large">
        <DocumentSummary document={document} />
        <DocumentCardTabs document={document} />
      </Flex>
    </section>
  );
}
