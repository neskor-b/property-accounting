import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Alert, Button, Divider, Empty, Flex, Typography } from 'antd';
import { SearchSelect } from '../../../../../renderer/lib/components';
import { RendererError } from '../../../../../renderer/lib/invoke-accounting-api';
import type { useDocumentCardQuery } from '../../../api/document-api';
import { useDocumentLinkMutation, useDocumentOptionSource } from '../../../api/document-api';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentLinksTabProps {
  document: DocumentCardData;
}

function mutationErrorMessage(error: Error | null, fallbackMessage: string): string | null {
  if (!error) {
    return null;
  }

  return error instanceof RendererError ? error.message : fallbackMessage;
}

export function DocumentLinksTab({ document }: DocumentLinksTabProps) {
  const link = useDocumentLinkMutation(document.id);
  const [targetDocumentId, setTargetDocumentId] = useState('');
  const candidates = useDocumentOptionSource({
    selectedValue: targetDocumentId,
    excludedId: document.id,
    toOption: (candidate) => ({
      value: candidate.id,
      label: candidate.number
        ? `${candidate.documentTypeName} · ${candidate.number}`
        : candidate.documentTypeName,
    }),
  });

  async function linkDocument(): Promise<void> {
    if (targetDocumentId === '') {
      return;
    }

    try {
      await link.mutateAsync(targetDocumentId);
      setTargetDocumentId('');
    } catch (error) {
      if (!(error instanceof RendererError)) {
        throw error;
      }
    }
  }

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="flex-start" wrap>
        <div style={{ flex: '1 1 360px', minWidth: 240 }}>
          <SearchSelect
            id="document-link-target"
            label="Зв’язати з документом"
            placeholder="Оберіть документ"
            source={candidates}
            value={targetDocumentId}
            onChange={setTargetDocumentId}
            onBlur={() => undefined}
            disabled={false}
            emptyNotice={
              <Typography.Text type="secondary">Інших документів ще немає</Typography.Text>
            }
            popupAction={null}
          />
        </div>

        <Button
          type="primary"
          disabled={targetDocumentId === ''}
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
