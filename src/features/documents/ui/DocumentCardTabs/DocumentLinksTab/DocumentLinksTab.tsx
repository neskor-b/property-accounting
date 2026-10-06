import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  App as AntdApp,
  Button,
  Divider,
  Empty,
  Flex,
  Popconfirm,
  Table,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { DocumentDto } from '../../../../../shared/contracts';
import { SearchSelect } from '../../../../../renderer/lib/components';
import { failureNotification } from '../../../../../renderer/lib/invoke-accounting-api';
import type { useDocumentCardQuery } from '../../../api/document-api';
import {
  useDocumentLinkMutation,
  useDocumentUnlinkMutation,
  useDocumentOptionSource,
} from '../../../api/document-api';
import styles from './DocumentLinksTab.module.css';
import { formatDate } from '../../../../../renderer/lib/format-date';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentLinksTabProps {
  document: DocumentCardData;
}

export function DocumentLinksTab({ document }: DocumentLinksTabProps) {
  const { notification } = AntdApp.useApp();
  const link = useDocumentLinkMutation(document.id);
  const unlink = useDocumentUnlinkMutation(document.id);
  const busy = link.isPending || unlink.isPending;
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
    if (busy || targetDocumentId === '') {
      return;
    }

    try {
      await link.mutateAsync(targetDocumentId);
      setTargetDocumentId('');
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося зв’язати документи'));
    }
  }

  async function unlinkDocument(targetId: string): Promise<void> {
    if (busy) {
      return;
    }

    try {
      await unlink.mutateAsync(targetId);
      notification.success({ title: 'Документ відкріплено' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкріпити документ'));
    }
  }

  const columns: ColumnsType<DocumentDto> = [
    { title: 'Тип', dataIndex: 'documentTypeName' },
    {
      title: 'Номер',
      key: 'number',
      render: (_: unknown, linked) => (
        <Link
          to="/documents/$documentId"
          params={{ documentId: linked.id }}
          className={styles.documentLink}
        >
          {linked.number ?? 'Без номера'}
        </Link>
      ),
    },
    {
      title: 'Дата документа',
      dataIndex: 'documentDate',
      render: (value: string | null) => (value ? formatDate(value) : '—'),
    },
    {
      title: 'Дії',
      key: 'actions',
      render: (_: unknown, linked) => (
        <Popconfirm
          title="Відкріпити документ?"
          description="Зв’язок між документами буде видалено. Самі документи залишаться."
          okText="Відкріпити"
          cancelText="Скасувати"
          onConfirm={() => unlinkDocument(linked.id)}
          okButtonProps={{ danger: true }}
          disabled={busy}
        >
          <Button
            type="link"
            danger
            disabled={busy}
            loading={unlink.isPending && unlink.variables === linked.id}
            aria-label={`Відкріпити ${linked.documentTypeName} ${linked.number ?? 'без номера'}`}
          >
            Відкріпити
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <Flex vertical gap="middle">
      <Flex gap="small" align="flex-start">
        <SearchSelect
          id="document-link-target"
          className={styles.documentSelect}
          label="Зв’язати з документом"
          placeholder="Оберіть документ"
          source={candidates}
          value={targetDocumentId}
          onChange={setTargetDocumentId}
          onBlur={() => undefined}
          disabled={busy}
          emptyNotice={
            <Typography.Text type="secondary">Інших документів ще немає</Typography.Text>
          }
          popupAction={null}
        />

        <Button
          type="primary"
          disabled={busy || targetDocumentId === ''}
          loading={link.isPending}
          onClick={() => void linkDocument()}
        >
          Зв'язати
        </Button>
      </Flex>

      <Divider style={{ margin: 0 }} />

      <Table
        rowKey="id"
        size="small"
        columns={columns}
        dataSource={[...document.linkedDocuments]}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов’язаних документів немає" />
          ),
        }}
      />
    </Flex>
  );
}
