import { Alert, App as AntdApp, Button, Flex } from 'antd';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { AlertState, LoadingState, Page } from '../../../../renderer/lib/components';
import { formatUkrainianCount } from '../../../../renderer/lib/format-ukrainian-count';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useGeneratedDocumentOpenMutation,
  useGeneratedDocumentSaveAsMutation,
  useGeneratedDocumentValuesQuery,
  useTemplateQuery,
} from '../../api/document-template-api';
import { GenerationForm } from '../../ui/GenerationForm';

const generateRoute = getRouteApi('/tools/document-templates/$templateId/generate');

const fieldForms = { one: 'поле', few: 'поля', many: 'полів', other: 'поля' } as const;
const listForms = { one: 'список', few: 'списки', many: 'списків', other: 'списку' } as const;

export function TemplateGeneratePage() {
  const { templateId } = generateRoute.useParams();
  const { from } = generateRoute.useSearch();
  const navigate = useNavigate();
  const { notification } = AntdApp.useApp();
  const template = useTemplateQuery(templateId);
  const previous = useGeneratedDocumentValuesQuery(from);
  const open = useGeneratedDocumentOpenMutation();
  const saveAs = useGeneratedDocumentSaveAsMutation();

  async function openGenerated(id: string): Promise<void> {
    try {
      const result = await open.mutateAsync(id);
      if (result.status === 'REVEALED') {
        notification.info({ message: 'Файл показано в теці' });
      }
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відкрити сформований документ'));
    }
  }

  async function saveGenerated(id: string): Promise<void> {
    try {
      await saveAs.mutateAsync(id);
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося зберегти сформований документ'));
    }
  }

  function onGenerated(result: { readonly id: string; readonly fileName: string }): void {
    notification.success({
      key: `generated-document:${result.id}`,
      message: 'Документ сформовано',
      description: result.fileName,
      btn: (
        <Flex gap="small">
          <Button size="small" onClick={() => void openGenerated(result.id)}>
            Відкрити
          </Button>
          <Button size="small" onClick={() => void saveGenerated(result.id)}>
            Зберегти як…
          </Button>
        </Flex>
      ),
    });
    void navigate({
      to: '/tools/document-templates',
      search: (current) => ({ ...current, tab: 'generated', page: 1 }),
    });
  }

  const isLoading = template.isLoading || (from !== undefined && previous.isLoading);
  const loadFailed = template.isError || (from !== undefined && previous.isError);
  const wrongTemplate =
    from !== undefined && previous.data && previous.data.templateId !== templateId;

  const form = template.data?.form;
  const subtitle = form
    ? [
        'Формування документа з шаблону',
        form.fields.length > 0 ? formatUkrainianCount(form.fields.length, fieldForms) : null,
        form.lists.length > 0 ? formatUkrainianCount(form.lists.length, listForms) : null,
      ]
        .filter((part) => part !== null)
        .join(' · ')
    : undefined;

  return (
    <Page
      backTo="/tools/document-templates"
      title={template.data?.template.name ?? 'Формування документа'}
      subtitle={subtitle}
      actions={
        <Button
          onClick={() =>
            void navigate({
              to: '/tools/document-templates/$templateId/setup',
              params: { templateId },
            })
          }
        >
          Налаштувати поля
        </Button>
      }
    >
      {isLoading ? <LoadingState description="Завантаження шаблону…" /> : null}
      {loadFailed ? (
        <AlertState description="Не вдалося завантажити шаблон або значення документа" />
      ) : null}
      {wrongTemplate ? (
        <Alert type="error" showIcon title="Збережені значення належать іншому шаблону" />
      ) : null}
      {!isLoading && !loadFailed && !wrongTemplate && template.data ? (
        <Flex vertical gap="middle">
          {previous.data && previous.data.discardedLabels.length > 0 ? (
            <Alert
              type="warning"
              showIcon
              title={`Відкинуто мітки, яких більше немає в шаблоні: ${previous.data.discardedLabels.join(', ')}`}
            />
          ) : null}
          <GenerationForm
            key={`${templateId}:${from ?? ''}`}
            form={template.data.form}
            fieldKinds={template.data.fieldKinds}
            fieldCases={template.data.fieldCases}
            roles={template.data.roles}
            fieldRoles={template.data.fieldRoles}
            templateId={templateId}
            templateName={template.data.template.name}
            initialValues={previous.data?.values}
            documentId={null}
            onGenerated={onGenerated}
          />
        </Flex>
      ) : null}
    </Page>
  );
}
