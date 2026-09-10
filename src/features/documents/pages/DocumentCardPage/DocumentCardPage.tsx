import { getRouteApi } from '@tanstack/react-router';
import { Alert, Flex } from 'antd';
import {
  AlertState,
  EmptyState,
  LoadingState,
  Page,
  TagEditor,
} from '../../../../renderer/lib/components';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentCardQuery, useDocumentTagsMutation } from '../../api/document-api';
import { DocumentCardTabs } from '../../ui/DocumentCardTabs';
import { DocumentSummary } from '../../ui/DocumentSummary';

const documentCardRoute = getRouteApi('/documents/$documentId');

function mutationErrorMessage(error: Error | null): string | null {
  if (!error) {
    return null;
  }

  return error instanceof RendererError ? error.message : 'Не вдалося зберегти позначки';
}

export function DocumentCardPage() {
  const { documentId } = documentCardRoute.useParams();
  const { tab } = documentCardRoute.useSearch();
  const navigate = documentCardRoute.useNavigate();
  const card = useDocumentCardQuery(documentId);
  const setTags = useDocumentTagsMutation(documentId);

  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page
        title="Картка документа"
        subtitle="Опис документа, прив’язані операції, місце в обліку і стан"
      >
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
    <Page title={`${document.documentTypeName} ${document.number ?? ''}`.trim()}>
      <Flex vertical gap="large">
        <TagEditor
          value={document.tags}
          disabled={setTags.isPending}
          onChange={(next) => setTags.mutate(next)}
        />
        {setTags.error ? (
          <Alert type="error" showIcon title={mutationErrorMessage(setTags.error)} />
        ) : null}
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
