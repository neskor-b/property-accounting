import { useState } from 'react';
import { App as AntdApp, Button, Dropdown, Empty, Popconfirm, Space, Table } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { Link } from '@tanstack/react-router';
import type { TemplateSummaryDto } from '../../../../shared/document-templates/contract';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useTemplateDeleteMutation,
  useTemplateOpenOriginalMutation,
} from '../../api/document-template-api';
import { TemplateRenameModal } from './TemplateRenameModal';
import { MarkupHelp } from '../MarkupHelp';

const dateTimeFormat = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' });

export function TemplateTable({
  templates,
  loading,
  onImport,
}: {
  readonly templates: readonly TemplateSummaryDto[];
  readonly loading: boolean;
  readonly onImport: () => Promise<void>;
}) {
  const { notification } = AntdApp.useApp();
  const [renaming, setRenaming] = useState<TemplateSummaryDto | null>(null);
  const [deletionTarget, setDeletionTarget] = useState<TemplateSummaryDto | null>(null);
  const remove = useTemplateDeleteMutation();
  const openOriginal = useTemplateOpenOriginalMutation();

  async function open(id: string): Promise<void> {
    try {
      await openOriginal.mutateAsync(id);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкрити оригінал шаблону'));
    }
  }

  async function deleteTemplate(id: string): Promise<void> {
    try {
      await remove.mutateAsync(id);
      setDeletionTarget(null);
      notification.success({ title: 'Шаблон видалено' });
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося видалити шаблон'));
    }
  }

  const columns: ColumnsType<TemplateSummaryDto> = [
    {
      title: 'Назва',
      dataIndex: 'name',
      render: (_name: string, template) => (
        <Link
          to="/tools/document-templates/$templateId/generate"
          params={{ templateId: template.id }}
        >
          {template.name}
        </Link>
      ),
    },
    {
      title: 'Поля',
      render: (_value: unknown, template) => {
        const names = template.fieldNames.join(', ');
        const characters = Array.from(names);
        return (
          <span title={names}>
            {characters.length > 60 ? `${characters.slice(0, 59).join('')}…` : names}
          </span>
        );
      },
    },
    {
      title: 'Змінено',
      dataIndex: 'updatedAt',
      render: (value: string) => dateTimeFormat.format(new Date(value)),
    },
    {
      title: 'Дії',
      align: 'center',
      width: 72,
      render: (_value: unknown, template) => (
        <Popconfirm
          open={deletionTarget?.id === template.id}
          title="Видалити шаблон?"
          description={
            template.generatedCount > 0
              ? `Сформовані документи (${template.generatedCount}) залишаться доступними.`
              : 'Шаблон буде видалено.'
          }
          okText="Видалити"
          cancelText="Скасувати"
          okButtonProps={{ danger: true }}
          onConfirm={() => deleteTemplate(template.id)}
          onCancel={() => setDeletionTarget(null)}
        >
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: 'generate',
                  label: (
                    <Link
                      to="/tools/document-templates/$templateId/generate"
                      params={{ templateId: template.id }}
                    >
                      Сформувати
                    </Link>
                  ),
                },
                {
                  key: 'setup',
                  label: (
                    <Link
                      to="/tools/document-templates/$templateId/setup"
                      params={{ templateId: template.id }}
                    >
                      Налаштувати поля
                    </Link>
                  ),
                },
                { key: 'open', label: 'Відкрити в Word' },
                { key: 'rename', label: 'Перейменувати' },
                { key: 'delete', label: 'Видалити', danger: true },
              ],
              onClick: ({ key }) => {
                if (key === 'open') void open(template.id);
                if (key === 'rename') setRenaming(template);
                if (key === 'delete') setDeletionTarget(template);
              },
            }}
          >
            <Button
              type="text"
              icon={<MoreOutlined />}
              aria-label={`Дії для шаблону ${template.name}`}
              loading={
                (openOriginal.isPending && openOriginal.variables === template.id) ||
                (remove.isPending && remove.variables === template.id)
              }
            />
          </Dropdown>
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      <Table
        rowKey="id"
        dataSource={[...templates]}
        columns={columns}
        loading={{ spinning: loading, description: 'Завантаження шаблонів…' }}
        pagination={false}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Шаблонів ще немає. Додайте мітки у файл Word і імпортуйте його."
            >
              <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                <MarkupHelp />
                <Button onClick={() => void onImport()}>Новий шаблон</Button>
              </Space>
            </Empty>
          ),
        }}
      />
      {templates.length > 0 ? (
        <div style={{ marginTop: 16 }}>
          <MarkupHelp />
        </div>
      ) : null}
      {renaming ? (
        <TemplateRenameModal
          key={renaming.id}
          template={renaming}
          onClose={() => setRenaming(null)}
        />
      ) : null}
    </>
  );
}
