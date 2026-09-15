import { getRouteApi } from '@tanstack/react-router';
import { App as AntdApp, Flex } from 'antd';
import {
  AlertState,
  EmptyState,
  LoadingState,
  Page,
  TagEditor,
} from '../../../../renderer/lib/components';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useDocumentCardQuery, useDocumentTagsMutation } from '../../api/document-api';
import { DocumentCardTabs } from '../../ui/DocumentCardTabs';
import { DocumentSummary } from '../../ui/DocumentSummary';

const documentCardRoute = getRouteApi('/documents/$documentId');

export function DocumentCardPage() {
  const { notification } = AntdApp.useApp();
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
          onChange={(next) =>
            void setTags
              .mutateAsync(next)
              .catch((error: unknown) =>
                notification.error(
                  failureNotification(error, 'Не вдалося зберегти позначки'),
                ),
              )
          }
        />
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
