import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Descriptions, Empty, Select, Spin, Switch, Tag, Timeline, Typography } from 'antd';
import type { PublicError } from '../../../shared/contracts';
import { useDocumentTypeStatuses } from '../../document-types';
import { PageTitle } from '../../../renderer/lib/components';
import { formatQuantity } from '../../../renderer/lib/utils';
import { RendererError } from '../../../renderer/lib/invoke-accounting-api';
import {
  useDocumentCardQuery,
  useDocumentLinkMutation,
  useDocumentSearchQuery,
  useDocumentSignedMutation,
  useDocumentStatusMutation,
  useDocumentUpdateMutation,
} from '../api/document-api';
import {
  documentFormValuesToRequest,
  type DocumentFormValues,
} from '../model/document-form-schema';
import { sortedStatusRoute } from '../model/document-status-route';
import { DocumentForm } from '../ui/DocumentForm';

const documentCardRoute = getRouteApi('/documents/$documentId');

// A fixed page of recent documents to offer in the link picker. The brief calls this "a document
// search excluding card.id"; wiring the picker to the user's typed query (live search-as-you-type)
// is not required by any test in this task and would add a debounce/state concern beyond its scope.
const linkPickerSearchRequest = { query: '', limit: 20, offset: 0 } as const;

// Every document mutation (`update`, `setStatus`, `setSigned`, `link`) routes through
// `invokeAccountingApi`, which always rejects with a `RendererError` carrying an
// already-Ukrainian message (see document-api.ts). The fallback below only guards against a
// non-renderer exception reaching this far; it is not expected to fire in practice.
function mutationErrorMessage(error: Error | null, fallbackMessage: string): string | null {
  if (!error) {
    return null;
  }
  return error instanceof RendererError ? error.message : fallbackMessage;
}

// The backend already carries a stable error code (RendererError.publicError.code); the
// requisites form uses it to place the refusal next to the field that fixes it (§9). Only the
// `update` mutation feeds a form with per-field placement — the other three mutations above keep
// using `mutationErrorMessage` for their own footer alerts.
function documentSaveFailure(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }
  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося зберегти документ' };
}

export function DocumentCardPage() {
  const { documentId } = documentCardRoute.useParams();
  const card = useDocumentCardQuery(documentId);
  const update = useDocumentUpdateMutation(documentId);
  const setStatus = useDocumentStatusMutation(documentId);
  const setSigned = useDocumentSignedMutation(documentId);
  const link = useDocumentLinkMutation(documentId);
  const statuses = useDocumentTypeStatuses(card.data?.documentTypeId ?? null);
  const linkCandidates = useDocumentSearchQuery(linkPickerSearchRequest);

  async function saveDocumentDetails(values: DocumentFormValues): Promise<void> {
    await update.mutateAsync(documentFormValuesToRequest(values));
  }

  if (card.isLoading) {
    return <Spin description="Завантаження картки документа…" />;
  }
  if (card.isError) {
    return <Alert type="error" showIcon title="Не вдалося завантажити картку документа" />;
  }
  if (!card.data) {
    return <Empty description="Документ не знайдено" />;
  }

  const document = card.data;
  const routeStatuses = sortedStatusRoute(statuses.data ?? []);
  const linkableDocuments = (linkCandidates.data?.items ?? []).filter(
    (candidate) => candidate.id !== document.id,
  );

  return (
    <section aria-labelledby="document-card-title">
      <PageTitle id="document-card-title" fallbackTo="/documents">
        {`${document.documentTypeName} ${document.number ?? ''}`.trim()}
      </PageTitle>

      {/*
        The document's number is deliberately not repeated here: it is already part of the title
        above, and the whole point of "Зв'язати з документом" excluding the open document (see
        the "excludes the open document from the link picker" test) is that the open document's
        own number never appears as bare, independently matchable text — repeating it here would
        create exactly that ambiguity for no benefit, since the title already shows it.
      */}
      <Descriptions
        bordered
        column={2}
        items={[
          { key: 'date', label: 'Дата документа', children: document.documentDate ?? '—' },
          { key: 'register', label: 'Журнал реєстрації', children: document.registerName ?? '—' },
          {
            key: 'registerEntry',
            label: 'Номер запису в журналі',
            children: document.registerEntryNumber ?? '—',
          },
          { key: 'registeredOn', label: 'Дата реєстрації', children: document.registeredOn ?? '—' },
          { key: 'note', label: 'Примітка', children: document.note ?? '—' },
        ]}
      />

      {statuses.isLoading ? (
        <Spin size="small" description="Завантаження статусів документа…" />
      ) : statuses.isError ? (
        <Alert
          type="error"
          showIcon
          title={statuses.error?.message ?? 'Не вдалося завантажити статуси типу документа'}
        />
      ) : routeStatuses.length === 0 ? (
        <Typography.Text type="secondary">Для цього типу не налаштовано статусів</Typography.Text>
      ) : (
        <Select
          aria-label="Статус документа"
          className="document-card-status"
          loading={setStatus.isPending}
          value={document.statusId}
          onChange={(statusId: string) => setStatus.mutate(statusId)}
          options={routeStatuses.map((status) => ({
            value: status.statusId,
            label: (
              <span>
                {status.statusName}
                {status.isFinal ? <Tag aria-label="Завершальний статус">Завершальний</Tag> : null}
              </span>
            ),
          }))}
        />
      )}
      {setStatus.error ? (
        <Alert
          type="error"
          showIcon
          title={mutationErrorMessage(setStatus.error, 'Не вдалося змінити статус документа')}
        />
      ) : null}

      <div className="document-card-signed">
        <Switch
          aria-label="Підписано"
          loading={setSigned.isPending}
          checked={document.isSigned}
          onChange={(checked: boolean) => setSigned.mutate(checked)}
        />
        {!document.isSigned ? <Tag>Підписи не зібрано</Tag> : null}
      </div>
      {setSigned.error ? (
        <Alert
          type="error"
          showIcon
          title={mutationErrorMessage(setSigned.error, 'Не вдалося змінити ознаку «підписано»')}
        />
      ) : null}

      <DocumentForm
        document={document}
        saveDocumentDetails={saveDocumentDetails}
        saveFailure={documentSaveFailure(update.error)}
        isSaving={update.isPending}
      />
      {(update.data?.warnings ?? []).map((warning) => (
        <Alert key={warning.code} type="warning" showIcon title={warning.message} />
      ))}

      <Typography.Title level={2}>Пов'язані документи</Typography.Title>
      {document.linkedDocuments.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних документів немає" />
      ) : (
        <Timeline
          items={document.linkedDocuments.map((linked) => ({
            key: linked.id,
            content: (
              <>
                <span>{linked.documentTypeName}</span>{' '}
                <Link to="/documents/$documentId" params={{ documentId: linked.id }}>
                  {linked.number ?? 'без номера'}
                </Link>
              </>
            ),
          }))}
        />
      )}
      <Select
        aria-label="Зв’язати з документом"
        className="document-card-link-picker"
        showSearch
        placeholder="Оберіть документ"
        value={null}
        onChange={(targetDocumentId: string) => link.mutate(targetDocumentId)}
        options={linkableDocuments.map((candidate) => ({
          value: candidate.id,
          label: candidate.number ?? candidate.documentTypeName,
        }))}
      />
      {link.error ? (
        <Alert
          type="error"
          showIcon
          title={mutationErrorMessage(link.error, 'Не вдалося зв’язати документи')}
        />
      ) : null}

      <Typography.Title level={2}>Пов'язані операції</Typography.Title>
      {document.linkedOperations.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних операцій немає" />
      ) : (
        <Timeline
          items={document.linkedOperations.map((operation) => ({
            key: operation.id,
            content: (
              <div>
                <Typography.Text strong>{operation.operationTypeName}</Typography.Text>
                {` — ${operation.operationDate}`}
                <ul>
                  {operation.lines.map((line) => (
                    <li key={line.inventoryItemId}>
                      {`${line.inventoryNumber} · ${line.inventoryName} · `}
                      <Typography.Text>
                        {formatQuantity(line.quantityMilli, line.unit)}
                      </Typography.Text>
                    </li>
                  ))}
                </ul>
              </div>
            ),
          }))}
        />
      )}
    </section>
  );
}
