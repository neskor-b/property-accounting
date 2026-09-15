import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { App as AntdApp, Button, Divider, Empty, Flex, Typography } from 'antd';
import { SearchSelect } from '../../../../../renderer/lib/components';
import { failureNotification } from '../../../../../renderer/lib/invoke-accounting-api';
import type { useDocumentCardQuery } from '../../../api/document-api';
import { useDocumentLinkMutation, useDocumentOptionSource } from '../../../api/document-api';
import styles from './DocumentLinksTab.module.css';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentLinksTabProps {
  document: DocumentCardData;
}

export function DocumentLinksTab({ document }: DocumentLinksTabProps) {
  const { notification } = AntdApp.useApp();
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
      notification.error(failureNotification(error, 'Не вдалося зв’язати документи'));
    }
  }

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="flex-start" wrap>
        <SearchSelect
          id="document-link-target"
          className={styles.documentSelect}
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

        <Button
          type="primary"
          disabled={targetDocumentId === ''}
          loading={link.isPending}
          onClick={() => void linkDocument()}
        >
          Зв'язати
        </Button>
      </Flex>

      <Divider style={{ margin: 0 }} />

      {document.linkedDocuments.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних документів немає" />
      ) : (
        <Flex vertical>
          {document.linkedDocuments.map((linked, index) => (
            <div key={linked.id}>
              <Typography.Text type="secondary" style={{ display: 'block' }}>
                {linked.documentTypeName}
              </Typography.Text>
              <Link
                to="/documents/$documentId"
                params={{ documentId: linked.id }}
                className={styles.documentLink}
              >
                {linked.number ?? 'Без номера'}
              </Link>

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
