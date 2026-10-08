import { getRouteApi, Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Flex, Popconfirm, Tooltip, Typography } from 'antd';
import { DangerZone, Page, QueryState, TagEditor } from '../../../../renderer/lib/components';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import {
  useDocumentCardQuery,
  useDocumentDeleteMutation,
  useDocumentTagsMutation,
} from '../../api/document-api';
import { DocumentCardTabs } from '../../ui/DocumentCardTabs';
import { DocumentSummary } from '../../ui/DocumentSummary';

const documentCardRoute = getRouteApi('/documents/$documentId');

export function DocumentCardPage() {
  const toastFailure = useFailureToast();
  const { notification } = AntdApp.useApp();
  const { documentId } = documentCardRoute.useParams();
  const { GeneratedFilesSection } = documentCardRoute.useRouteContext();
  const { tab } = documentCardRoute.useSearch();
  const navigate = documentCardRoute.useNavigate();
  const card = useDocumentCardQuery(documentId);
  const deleteDocument = useDocumentDeleteMutation(documentId);
  const setTags = useDocumentTagsMutation(documentId);

  const cardDocument = card.data;

  async function confirmDelete() {
    try {
      await deleteDocument.mutateAsync();
      await navigate({ to: '/documents' });
      notification.success({ title: 'Документ видалено' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося видалити документ'));
    }
  }

  return (
    <Page
      backTo="/documents"
      title={
        cardDocument
          ? `${cardDocument.documentTypeName} ${cardDocument.number ?? ''}`.trim()
          : 'Картка документа'
      }
      subtitle={
        cardDocument ? undefined : 'Опис документа, прив’язані операції, місце в обліку і стан'
      }
    >
      <QueryState
        query={card}
        loading="Завантаження картки документа…"
        failed="Не вдалося завантажити картку документа"
        missing="Документ не знайдено"
      >
        {(document) => {
          const operationCount = document.linkedOperations.length;
          const linkCount = document.linkedDocuments.length;
          return (
            <Flex vertical gap="large">
              <TagEditor
                value={document.tags}
                disabled={setTags.isPending}
                onChange={(next) =>
                  void setTags.mutateAsync(next).catch(toastFailure('Не вдалося зберегти позначки'))
                }
              />
              <DocumentSummary document={document} />
              {/* `state: 'ALL'`: an archived card lists the document on its own tab too, so the count
                  on the link and the list it opens must not disagree. */}
              {document.linkedInventoryCount > 0 ? (
                <Link to="/inventory" search={{ query: '', documentId, state: 'ALL' }}>
                  Майно за документом ({document.linkedInventoryCount})
                </Link>
              ) : (
                <Tooltip title="Документ не пов'язаний з жодним майном">
                  <Typography.Text disabled>Майно за документом (0)</Typography.Text>
                </Tooltip>
              )}
              <DocumentCardTabs
                document={document}
                tab={tab}
                onTabChange={(nextTab) =>
                  navigate({ search: (current) => ({ ...current, tab: nextTab }) })
                }
              />
              <GeneratedFilesSection key={documentId} documentId={documentId} />
              <DangerZone
                title="Видалення документа"
                description={
                  operationCount > 0
                    ? `Документ є підставою ${formatUkrainianCount(operationCount, {
                        one: 'операції',
                        few: 'операцій',
                        many: 'операцій',
                        other: 'операції',
                      })}. Щоб видалити його, спершу видаліть ці операції або змініть у них підставу.`
                    : 'Документ без операцій можна видалити разом із його зв’язками й позначками.'
                }
                action={
                  operationCount > 0 ? (
                    <Button danger disabled>
                      Видалити документ
                    </Button>
                  ) : (
                    <Popconfirm
                      title="Видалити документ?"
                      description={`Документ зникне з реєстру й головної.${
                        linkCount > 0
                          ? ` Буде знято зв’язки з іншими документами: ${linkCount}.`
                          : ''
                      }`}
                      okText="Видалити"
                      cancelText="Скасувати"
                      okButtonProps={{ danger: true }}
                      onConfirm={confirmDelete}
                    >
                      <Button danger loading={deleteDocument.isPending}>
                        Видалити документ
                      </Button>
                    </Popconfirm>
                  )
                }
              />
            </Flex>
          );
        }}
      </QueryState>
    </Page>
  );
}
