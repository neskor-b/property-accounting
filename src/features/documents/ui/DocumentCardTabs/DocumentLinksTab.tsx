import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Alert, Button, Divider, Empty, Flex, Select, Typography } from 'antd';
import { RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import type { useDocumentCardQuery } from '../../api/document-api';
import { useDocumentLinkMutation, useDocumentSearchQuery } from '../../api/document-api';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentLinksTabProps {
  document: DocumentCardData;
}

const linkPickerSearchRequest = {
  query: '',
  limit: 20,
  offset: 0,
} as const;

function mutationErrorMessage(error: Error | null, fallbackMessage: string): string | null {
  if (!error) {
    return null;
  }

  return error instanceof RendererError ? error.message : fallbackMessage;
}

export function DocumentLinksTab({ document }: DocumentLinksTabProps) {
  const link = useDocumentLinkMutation(document.id);
  const linkCandidates = useDocumentSearchQuery(linkPickerSearchRequest);
  const [targetDocumentId, setTargetDocumentId] = useState<string>();

  const linkableDocuments = (linkCandidates.data?.items ?? []).filter(
    (candidate) => candidate.id !== document.id,
  );

  async function linkDocument(): Promise<void> {
    if (!targetDocumentId) {
      return;
    }

    try {
      await link.mutateAsync(targetDocumentId);
      setTargetDocumentId(undefined);
    } catch (error) {
      if (!(error instanceof RendererError)) {
        throw error;
      }
    }
  }

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="flex-start" wrap>
        <Select
          aria-label="Зв’язати з документом"
          style={{ flex: '1 1 360px', minWidth: 240 }}
          showSearch={{ optionFilterProp: 'label' }}
          placeholder="Оберіть документ"
          loading={linkCandidates.isLoading}
          value={targetDocumentId}
          onChange={setTargetDocumentId}
          options={linkableDocuments.map((candidate) => ({
            value: candidate.id,
            label: candidate.number
              ? `${candidate.documentTypeName} · ${candidate.number}`
              : candidate.documentTypeName,
          }))}
          notFoundContent="Документів не знайдено"
        />

        <Button
          type="primary"
          disabled={!targetDocumentId}
          loading={link.isPending}
          onClick={() => void linkDocument()}
        >
          Зв'язати
        </Button>
      </Flex>

      {link.error ? (
        <Alert
          type="error"
          showIcon
          title={mutationErrorMessage(link.error, 'Не вдалося зв’язати документи')}
        />
      ) : null}

      <Divider style={{ margin: 0 }} />

      {document.linkedDocuments.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних документів немає" />
      ) : (
        <Flex vertical>
          {document.linkedDocuments.map((linked, index) => (
            <div key={linked.id}>
              <Flex justify="space-between" align="center" gap="middle" wrap>
                <div>
                  <Typography.Text type="secondary" style={{ display: 'block' }}>
                    {linked.documentTypeName}
                  </Typography.Text>
                  <Typography.Text strong>{linked.number ?? 'Без номера'}</Typography.Text>
                </div>

                <Link to="/documents/$documentId" params={{ documentId: linked.id }}>
                  Відкрити
                </Link>
              </Flex>

              {index < document.linkedDocuments.length - 1 ? (
                <Divider style={{ margin: '12px 0' }} />
              ) : null}
            </div>
          ))}
        </Flex>
      )}
    </Flex>
  );
}
