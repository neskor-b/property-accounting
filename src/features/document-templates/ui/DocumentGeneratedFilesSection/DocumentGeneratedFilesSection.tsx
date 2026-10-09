import { useState } from 'react';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Empty,
  Flex,
  Popconfirm,
  Select,
  Space,
  Table,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import type { GeneratedDocumentSummaryDto } from '../../../../shared/document-templates/contract';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useGeneratedDocumentListQuery,
  useGeneratedDocumentOpenMutation,
  useGeneratedDocumentSaveAsMutation,
  useGeneratedDocumentUnlinkMutation,
  useTemplateListQuery,
} from '../../api/document-template-api';
import { GenerateFromTemplateModal } from './GenerateFromTemplateModal';

const pageSize = 20;
const dateTimeFormat = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' });

export function DocumentGeneratedFilesSection({ documentId }: { readonly documentId: string }) {
  const { notification } = AntdApp.useApp();
  const [page, setPage] = useState(1);
  const [choosingTemplate, setChoosingTemplate] = useState(false);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const files = useGeneratedDocumentListQuery({
    documentId,
    query: '',
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const templates = useTemplateListQuery();
  const open = useGeneratedDocumentOpenMutation();
  const saveAs = useGeneratedDocumentSaveAsMutation();
  const unlink = useGeneratedDocumentUnlinkMutation();

  async function openFile(id: string): Promise<void> {
    try {
      const result = await open.mutateAsync(id);
      if (result.status === 'REVEALED') notification.info({ message: 'Файл показано в теці' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкрити сформований документ'));
    }
  }

  async function saveFile(id: string): Promise<void> {
    try {
      await saveAs.mutateAsync(id);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося зберегти сформований документ'));
    }
  }

  async function unlinkFile(id: string): Promise<void> {
    try {
      await unlink.mutateAsync(id);
      if (files.data?.items.length === 1 && page > 1) setPage(page - 1);
      notification.success({ message: 'Файл відв’язано від документа' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відв’язати файл від документа'));
    }
  }

  function onGenerated(result: { readonly id: string; readonly fileName: string }): void {
    setTemplateId(null);
    setPage(1);
    notification.success({
      key: `generated-document:${result.id}`,
      message: 'Документ сформовано',
      description: result.fileName,
      btn: (
        <Flex gap="small">
          <Button size="small" onClick={() => void openFile(result.id)}>
            Відкрити
          </Button>
          <Button size="small" onClick={() => void saveFile(result.id)}>
            Зберегти як…
          </Button>
        </Flex>
      ),
    });
  }

  const columns: ColumnsType<GeneratedDocumentSummaryDto> = [
    { title: 'Назва', dataIndex: 'title' },
    { title: 'Шаблон', dataIndex: 'templateName' },
    {
      title: 'Створено',
      dataIndex: 'createdAt',
      render: (value: string) => dateTimeFormat.format(new Date(value)),
    },
    {
      title: 'Дії',
      render: (_value: unknown, file) => (
        <Space wrap>
          <Button
            type="link"
            onClick={() => void openFile(file.id)}
            loading={open.isPending && open.variables === file.id}
          >
            Відкрити
          </Button>
          <Button
            type="link"
            onClick={() => void saveFile(file.id)}
            loading={saveAs.isPending && saveAs.variables === file.id}
          >
            Зберегти як…
          </Button>
          <Popconfirm
            title="Відв’язати файл від документа?"
            description="Файл залишиться у «Сформованих документах»."
            okText="Відв’язати"
            cancelText="Скасувати"
            onConfirm={() => unlinkFile(file.id)}
          >
            <Button type="link" loading={unlink.isPending && unlink.variables === file.id}>
              Відв’язати
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title="Сформовані файли"
      extra={
        <Space wrap>
          {choosingTemplate ? (
            <Select
              aria-label="Виберіть шаблон для формування"
              placeholder="Виберіть шаблон"
              showSearch
              optionFilterProp="label"
              loading={templates.isLoading}
              notFoundContent={
                templates.isLoading ? (
                  'Завантаження шаблонів…'
                ) : templates.isError ? (
                  <Button type="link" onClick={() => void templates.refetch()}>
                    Повторити завантаження шаблонів
                  </Button>
                ) : templates.data?.length === 0 ? (
                  <Link to="/tools/document-templates">Імпортувати шаблон</Link>
                ) : (
                  'За пошуком шаблонів не знайдено'
                )
              }
              style={{ minWidth: 240 }}
              options={
                templates.data?.map((template) => ({ value: template.id, label: template.name })) ??
                []
              }
              onChange={(value: string) => {
                setTemplateId(value);
                setChoosingTemplate(false);
              }}
            />
          ) : null}
          <Button onClick={() => setChoosingTemplate((current) => !current)}>
            Сформувати з шаблону
          </Button>
        </Space>
      }
    >
      {templates.isError && choosingTemplate ? (
        <Alert type="error" showIcon title="Не вдалося завантажити шаблони" />
      ) : null}
      {files.isError ? (
        <Alert type="error" showIcon title="Не вдалося завантажити сформовані файли" />
      ) : (
        <Table
          rowKey="id"
          dataSource={[...(files.data?.items ?? [])]}
          columns={columns}
          loading={files.isLoading}
          scroll={{ x: 760 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Сформованих файлів ще немає"
              />
            ),
          }}
          pagination={{
            current: page,
            pageSize,
            total: files.data?.total ?? 0,
            showSizeChanger: false,
            onChange: setPage,
          }}
        />
      )}
      {templateId ? (
        <GenerateFromTemplateModal
          key={templateId}
          documentId={documentId}
          templateId={templateId}
          onClose={() => setTemplateId(null)}
          onGenerated={onGenerated}
        />
      ) : null}
    </Card>
  );
}
