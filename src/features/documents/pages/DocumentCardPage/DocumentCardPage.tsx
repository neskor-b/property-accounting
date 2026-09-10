import { getRouteApi } from '@tanstack/react-router';
import { Flex } from 'antd';
import { AlertState, EmptyState, LoadingState, Page } from '../../../../renderer/lib/components';
import { useDocumentCardQuery } from '../../api/document-api';
import { DocumentCardTabs } from '../../ui/DocumentCardTabs';
import { DocumentSummary } from '../../ui/DocumentSummary';

const documentCardRoute = getRouteApi('/documents/$documentId');

export function DocumentCardPage() {
  const { documentId } = documentCardRoute.useParams();
  const { tab } = documentCardRoute.useSearch();
  const navigate = documentCardRoute.useNavigate();
  const card = useDocumentCardQuery(documentId);

  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page title="Картка документа" backTo="/documents">
        {card.isLoading ? <LoadingState description="Завантаження картки документа…" /> : null}
        {card.isError ? <AlertState description="Не вдалося завантажити картку документа" /> : null}
        {!card.isLoading && !card.isError && !card.data ? (
          <EmptyState description="Документ не знайдено" />
        ) : null}
      </Page>
    );
  }

  const document = card.data;

  return (
    <Page
      title={`${document.documentTypeName} ${document.number ?? ''}`.trim()}
      backTo="/documents"
    >
      <Flex vertical gap="large">
        <DocumentSummary document={document} />
        <DocumentCardTabs
          document={document}
          tab={tab}
          onTabChange={(nextTab) =>
            navigate({ search: (current) => ({ ...current, tab: nextTab }) })
          }
        />
      </Flex>
    </Page>
  );
}
