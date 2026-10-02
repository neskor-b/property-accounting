import { App as AntdApp, Button, Flex, Typography } from 'antd';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { AlertState, LoadingState, Page } from '../../../../renderer/lib/components';
import { useTemplateQuery } from '../../api/document-template-api';
import { templateScopes } from '../../model/template-setup';
import type { TemplateFieldAddressDto } from '../../model/template-field-kinds';
import { ScopeSetupCard } from '../../ui/TemplateSetup';
import { FieldSetupEditor } from '../../ui/TemplateSetup/FieldSetupEditor';

const setupRoute = getRouteApi('/tools/document-templates/$templateId/setup');

export function TemplateSetupPage() {
  const { templateId } = setupRoute.useParams();
  const navigate = useNavigate();
  const { notification } = AntdApp.useApp();
  const template = useTemplateQuery(templateId);
  const [editing, setEditing] = useState<TemplateFieldAddressDto | null>(null);
  const [saved, setSaved] = useState(false);

  function finish(): void {
    notification.success({
      title: 'Шаблон готовий',
      description: 'Налаштування збережено. Тепер можна створити документ.',
      btn: <Button type="primary" onClick={() => {
        notification.destroy(`template-ready:${templateId}`);
        void navigate({ to: '/tools/document-templates/$templateId/generate', params: { templateId } });
      }}>Створити документ</Button>,
      key: `template-ready:${templateId}`,
      duration: 0,
    });
    void navigate({ to: '/tools/document-templates', search: (current) => ({ ...current, tab: 'templates' }) });
  }

  return (
    <Page title={template.data?.template.name ?? 'Налаштування шаблону'} subtitle="Налаштуйте заповнення" backTo="/tools/document-templates"
      actions={<Button type="primary" disabled={!template.data || template.isError || editing !== null} onClick={finish}>Завершити налаштування</Button>}>
      {template.isLoading ? <LoadingState description="Завантаження шаблону…" /> : null}
      {template.isError ? <AlertState description="Не вдалося завантажити шаблон" /> : null}
      {template.data ? <Flex vertical gap="middle">
        <Typography.Paragraph style={{ marginBottom: 0 }}>
          Вкажіть, які поля заповнювати з довідників. Решту ви вводитимете вручну під час створення документа.
          {' '}Натисніть на спосіб заповнення, щоб змінити його.
        </Typography.Paragraph>
        {saved ? <Typography.Text type="success" role="status">Зміни збережено</Typography.Text> : null}
        {templateScopes(template.data.form).map((scope) => <ScopeSetupCard key={scope.list ?? ''} scope={scope} details={template.data}
          onEdit={(address) => { setEditing(address); setSaved(false); }} />)}
        {editing ? <FieldSetupEditor key={JSON.stringify(editing)} templateId={templateId} address={editing} details={template.data}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setSaved(true); }} /> : null}
      </Flex> : null}
    </Page>
  );
}
