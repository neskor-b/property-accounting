import { useState } from 'react';
import { App as AntdApp, Button, Dropdown, Empty, Table } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { MenuProps } from 'antd';
import { Link } from '@tanstack/react-router';
import type { GeneratedDocumentSummaryDto } from '../../../../shared/document-templates/contract';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useGeneratedDocumentDeleteMutation,
  useGeneratedDocumentOpenMutation,
  useGeneratedDocumentSaveAsMutation,
  useGeneratedDocumentUnlinkMutation,
} from '../../api/document-template-api';
import { LinkDocumentDialog } from '../LinkDocumentDialog';
import { GeneratedDocumentRenameModal } from './GeneratedDocumentRenameModal';

const dateTimeFormat = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' });

export function GeneratedDocumentTable({
  documents,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  onDeleted,
  hasQuery,
  hasFilter,
  onClearQuery,
  onClearFilter,
}: {
  readonly documents: readonly GeneratedDocumentSummaryDto[];
  readonly loading: boolean;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
  readonly onDeleted: () => void;
  readonly hasQuery: boolean;
  readonly hasFilter: boolean;
  readonly onClearQuery: () => void;
  readonly onClearFilter: () => void;
}) {
  const { notification, modal } = AntdApp.useApp();
  const [renaming, setRenaming] = useState<GeneratedDocumentSummaryDto | null>(null);
  const [linking, setLinking] = useState<GeneratedDocumentSummaryDto | null>(null);
  const open = useGeneratedDocumentOpenMutation();
  const saveAs = useGeneratedDocumentSaveAsMutation();
  const unlink = useGeneratedDocumentUnlinkMutation();
  const remove = useGeneratedDocumentDeleteMutation();

  async function openDocument(id: string): Promise<void> {
    try {
      const result = await open.mutateAsync(id);
      if (result.status === 'REVEALED') notification.info({ message: 'Файл показано в теці' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкрити сформований документ'));
    }
  }

  async function saveDocument(id: string): Promise<void> {
    try {
      await saveAs.mutateAsync(id);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося зберегти сформований документ'));
    }
  }

  async function unlinkDocument(id: string): Promise<void> {
    try {
      await unlink.mutateAsync(id);
      notification.success({ message: 'Файл відв’язано від документа' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відв’язати файл від документа'));
    }
  }

  async function deleteDocument(id: string): Promise<void> {
    try {
      await remove.mutateAsync(id);
      notification.success({ message: 'Сформований документ видалено' });
      onDeleted();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося видалити сформований документ'));
    }
  }

  function confirmDelete(document: GeneratedDocumentSummaryDto): void {
    modal.confirm({
      title: 'Видалити сформований документ?',
      content: document.title,
      okText: 'Видалити',
      okButtonProps: { danger: true },
      cancelText: 'Скасувати',
      onOk: () => deleteDocument(document.id),
    });
  }

  function actionsFor(document: GeneratedDocumentSummaryDto): MenuProps {
    return {
      items: [
        { key: 'open', label: 'Відкрити' },
        { key: 'save', label: 'Зберегти як…' },
        {
          key: 'repeat',
          disabled: document.templateId === null,
          label:
            document.templateId === null ? (
              'Сформувати ще раз'
            ) : (
              <Link
                to="/tools/document-templates/$templateId/generate"
                params={{ templateId: document.templateId }}
                search={{ from: document.id }}
              >
                Сформувати ще раз
              </Link>
            ),
        },
        document.documentId === null
          ? { key: 'link', label: 'Прив’язати до документа' }
          : { key: 'unlink', label: 'Відв’язати' },
        { key: 'rename', label: 'Перейменувати' },
        { key: 'delete', label: 'Видалити', danger: true },
      ],
      onClick: ({ key }) => {
        if (key === 'open') void openDocument(document.id);
        if (key === 'save') void saveDocument(document.id);
        if (key === 'link') setLinking(document);
        if (key === 'unlink') void unlinkDocument(document.id);
        if (key === 'rename') setRenaming(document);
        if (key === 'delete') confirmDelete(document);
      },
    };
  }

  const columns: ColumnsType<GeneratedDocumentSummaryDto> = [
    { title: 'Назва', dataIndex: 'title' },
    {
      title: 'Шаблон',
      render: (_value: unknown, document) =>
        document.templateId === null ? (
          '(шаблон видалено)'
        ) : (
          <Link
            to="/tools/document-templates/$templateId/generate"
            params={{ templateId: document.templateId }}
          >
            {document.templateName}
          </Link>
        ),
    },
    {
      title: 'Документ',
      render: (_value: unknown, document) =>
        document.documentId === null ? (
          '—'
        ) : (
          <Link to="/documents/$documentId" params={{ documentId: document.documentId }}>
            {document.documentLabel ?? 'Документ'}
          </Link>
        ),
    },
    {
      title: 'Створено',
      dataIndex: 'createdAt',
      render: (value: string) => dateTimeFormat.format(new Date(value)),
    },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_value: unknown, document) => (
        <Dropdown menu={actionsFor(document)} trigger={['click']}>
          <Button
            type="text"
            icon={<MoreOutlined />}
            aria-label={`Дії з документом ${document.title}`}
            loading={open.isPending && open.variables === document.id}
          />
        </Dropdown>
      ),
    },
  ];

  const emptyDescription =
    hasFilter && hasQuery
      ? 'За поточним пошуком і вибраним шаблоном документів не знайдено'
      : hasFilter
        ? 'За вибраним шаблоном сформованих документів немає'
        : hasQuery
          ? 'За поточним пошуком документів не знайдено'
          : 'Сформованих документів ще немає';

  return (
    <>
      <Table
        rowKey="id"
        dataSource={[...documents]}
        columns={columns}
        loading={{ spinning: loading, description: 'Завантаження сформованих документів…' }}
        scroll={{ x: 900 }}
        locale={{
          emptyText: (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyDescription}>
              {hasQuery ? <Button onClick={onClearQuery}>Скинути пошук</Button> : null}
              {hasFilter ? <Button onClick={onClearFilter}>Скинути фільтр шаблону</Button> : null}
            </Empty>
          ),
        }}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: false,
          onChange: onPageChange,
        }}
      />
      {renaming ? (
        <GeneratedDocumentRenameModal
          key={renaming.id}
          document={renaming}
          onClose={() => setRenaming(null)}
        />
      ) : null}
      {linking ? (
        <LinkDocumentDialog key={linking.id} generated={linking} onClose={() => setLinking(null)} />
      ) : null}
    </>
  );
}
