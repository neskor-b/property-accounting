import { useState } from 'react';
import { App as AntdApp, Alert, Button, Flex, Input, Tabs } from 'antd';
import type { TemplateMarkupIssueDto } from '../../../../shared/ipc/result';
import { useNavigate } from '@tanstack/react-router';
import { FilterChips, Page } from '../../../../renderer/lib/components';
import {
  failureNotification,
  publicErrorOf,
  RendererError,
} from '../../../../renderer/lib/invoke-accounting-api';
import { useTemplateImportMutation, useTemplateListQuery } from '../../api/document-template-api';
import { useGeneratedDocumentSearch } from '../../model/useGeneratedDocumentSearch';
import { GeneratedDocumentFilters, GeneratedDocumentTable } from '../../ui/GeneratedDocumentTable';
import { MarkupErrorsModal } from '../../ui/MarkupErrorsModal';
import { TemplateTable } from '../../ui/TemplateTable';

export function DocumentTemplatesPage() {
  const { notification } = AntdApp.useApp();
  const navigate = useNavigate();
  const templates = useTemplateListQuery();
  const generated = useGeneratedDocumentSearch();
  const { tab } = generated;
  const importTemplate = useTemplateImportMutation();
  const [markupIssues, setMarkupIssues] = useState<readonly TemplateMarkupIssueDto[] | null>(null);

  async function startImport(): Promise<void> {
    try {
      const result = await importTemplate.mutateAsync();
      if (result.status === 'CREATED') {
        await navigate({
          to: '/tools/document-templates/$templateId/setup',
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
      title={
        templates.error instanceof RendererError
          ? templates.error.message
          : 'Не вдалося завантажити шаблони'
      }
    />
  ) : (
    <TemplateTable
      templates={templates.data ?? []}
      loading={templates.isLoading}
      onImport={startImport}
    />
  );

  const generatedContent = (
    <Flex vertical gap="middle">
      <Flex gap="middle" align="center" justify="space-between">
        <Input.Search
          aria-label="Пошук за назвою сформованого документа"
          type="search"
          allowClear
          placeholder="Пошук за назвою"
          style={{ maxWidth: 560, flex: 1 }}
          value={generated.enteredQuery}
          onChange={(event) => generated.setEnteredQuery(event.target.value)}
        />
        <GeneratedDocumentFilters
          templates={templates.data ?? []}
          templateId={generated.templateId}
          onChange={generated.setTemplateId}
        />
      </Flex>
      {generated.templateId ? (
        <FilterChips
          chips={[
            {
              key: 'templateId',
              label: `Шаблон: ${templates.data?.find((template) => template.id === generated.templateId)?.name ?? '(шаблон видалено)'}`,
              onRemove: () => generated.setTemplateId(undefined),
            },
          ]}
          onClearAll={() => generated.setTemplateId(undefined)}
        />
      ) : null}
      {templates.isError ? (
        <Alert type="error" showIcon title="Не вдалося завантажити шаблони для фільтра" />
      ) : null}
      {generated.search.isError ? (
        <Alert
          type="error"
          showIcon
          title={
            generated.search.error instanceof RendererError
              ? generated.search.error.message
              : 'Не вдалося завантажити сформовані документи'
          }
        />
      ) : (
        <GeneratedDocumentTable
          documents={generated.search.data?.items ?? []}
          loading={generated.search.isFetching}
          page={generated.page}
          pageSize={generated.pageSize}
          total={generated.search.data?.total ?? 0}
          onPageChange={generated.setPage}
          onDeleted={() => {
            if (generated.search.data?.items.length === 1 && generated.page > 1) {
              generated.setPage(generated.page - 1);
            }
          }}
          hasQuery={generated.query !== ''}
          hasFilter={generated.templateId !== undefined}
          onClearQuery={() => generated.setEnteredQuery('')}
          onClearFilter={() => generated.setTemplateId(undefined)}
        />
      )}
    </Flex>
  );

  return (
    <Page
      stickyHeader={false}
      backTo="/tools"
      title="Документи з шаблонів"
      subtitle="Створюйте документи з власних файлів Word"
      actions={
        tab === 'templates' ? (
          <Button
            type="primary"
            onClick={() => void startImport()}
            loading={importTemplate.isPending}
          >
            Новий шаблон
          </Button>
        ) : undefined
      }
    >
      <Tabs
        activeKey={tab}
        onChange={(nextTab) =>
          navigate({
            to: '/tools/document-templates',
            search: (current) => ({
              ...current,
              tab: nextTab === 'generated' ? 'generated' : 'templates',
              page: 1,
            }),
          })
        }
        items={[
          { key: 'templates', label: 'Шаблони', children: templateContent },
          {
            key: 'generated',
            label: 'Сформовані документи',
            children: generatedContent,
          },
        ]}
      />
      {markupIssues !== null ? (
        <MarkupErrorsModal issues={markupIssues} onClose={() => setMarkupIssues(null)} />
      ) : null}
    </Page>
  );
}
