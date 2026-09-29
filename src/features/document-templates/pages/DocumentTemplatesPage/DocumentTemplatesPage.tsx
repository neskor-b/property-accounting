import { useState } from 'react';
import { App as AntdApp, Alert, Button, Empty, Tabs } from 'antd';
import type { TemplateMarkupIssueDto } from '../../../../shared/contracts';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { Page } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf, RendererError } from '../../../../renderer/lib/invoke-accounting-api';
import { useTemplateImportMutation, useTemplateListQuery } from '../../api/document-template-api';
import { MarkupErrorsModal } from '../../ui/MarkupErrorsModal';
import { TemplateTable } from '../../ui/TemplateTable';

const listRoute = getRouteApi('/tools/document-templates');

export function DocumentTemplatesPage() {
  const { notification } = AntdApp.useApp();
  const { tab } = listRoute.useSearch();
  const navigate = useNavigate();
  const templates = useTemplateListQuery();
  const importTemplate = useTemplateImportMutation();
  const [markupIssues, setMarkupIssues] = useState<readonly TemplateMarkupIssueDto[] | null>(null);

  async function startImport(): Promise<void> {
    try {
      const result = await importTemplate.mutateAsync();
      if (result.status === 'CREATED') {
        await navigate({
          to: '/tools/document-templates/$templateId/generate',
          params: { templateId: result.id },
        });
      }
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося імпортувати шаблон');
      if (failure?.code === 'TEMPLATE_MARKUP_INVALID') {
        setMarkupIssues(failure.issues);
      } else {
        notification.error(failureNotification(error, 'Не вдалося імпортувати шаблон'));
      }
    }
  }

  const templateContent = templates.isError ? (
    <Alert
      type="error"
      showIcon
      title={templates.error instanceof RendererError
        ? templates.error.message
        : 'Не вдалося завантажити шаблони'}
    />
  ) : (
    <TemplateTable templates={templates.data ?? []} loading={templates.isLoading} onImport={startImport} />
  );

  return (
    <Page
      title="Документи з шаблонів"
      subtitle="Створюйте документи з власних файлів Word"
      backTo="/tools"
      actions={tab === 'templates' ? (
        <Button type="primary" onClick={() => void startImport()} loading={importTemplate.isPending}>
          Новий шаблон
        </Button>
      ) : undefined}
    >
      <Tabs
        activeKey={tab}
        onChange={(nextTab) =>
          navigate({
            to: '/tools/document-templates',
            search: (current) => ({ ...current, tab: nextTab === 'generated' ? 'generated' : 'templates', page: 1 }),
          })
        }
        items={[
          { key: 'templates', label: 'Шаблони', children: templateContent },
          {
            key: 'generated',
            label: 'Сформовані документи',
            children: <Empty description="Перелік сформованих документів з’явиться тут" />,
          },
        ]}
      />
      {markupIssues !== null ? <MarkupErrorsModal issues={markupIssues} onClose={() => setMarkupIssues(null)} /> : null}
    </Page>
  );
}
