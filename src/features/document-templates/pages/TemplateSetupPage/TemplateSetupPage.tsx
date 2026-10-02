import { Button, Flex } from 'antd';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { AlertState, LoadingState, Page } from '../../../../renderer/lib/components';
import { useInventorySummariesQuery } from '../../../inventory';
import { useResponsiblePeopleQuery } from '../../../responsible-people';
import { useTemplateQuery } from '../../api/document-template-api';
import { templateScopes } from '../../model/template-setup';
import { PreviewSubjects, ScopeSetupCard } from '../../ui/TemplateSetup';

const setupRoute = getRouteApi('/tools/document-templates/$templateId/setup');

export function TemplateSetupPage() {
  const { templateId } = setupRoute.useParams();
  const navigate = useNavigate();
  const template = useTemplateQuery(templateId);
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const [chosenPersonId, setChosenPersonId] = useState<string | null>(null);
  const [itemId, setItemId] = useState('');
  const summaries = useInventorySummariesQuery(itemId === '' ? [] : [itemId]);

  const alphabetical = [...(people.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'uk-UA'));
  const previewPerson = alphabetical.find((person) => person.id === chosenPersonId) ?? alphabetical[0] ?? null;
  const previewItem = summaries.data?.find((item) => item.id === itemId) ?? null;

  return (
    <Page
      title={template.data?.template.name ?? 'Налаштування полів'}
      subtitle="Налаштування полів шаблону"
      backTo="/tools/document-templates"
      actions={(
        <Button
          type="primary"
          onClick={() => void navigate({ to: '/tools/document-templates/$templateId/generate', params: { templateId } })}
        >
          Перейти до заповнення
        </Button>
      )}
    >
      {template.isLoading ? <LoadingState description="Завантаження шаблону…" /> : null}
      {template.isError ? <AlertState description="Не вдалося завантажити шаблон" /> : null}
      {template.data ? (
        <Flex vertical gap="middle">
          <PreviewSubjects
            person={previewPerson}
            onPersonChange={(person) => setChosenPersonId(person.id)}
            itemId={itemId}
            item={previewItem}
            itemError={summaries.error}
            onItemChange={setItemId}
          />
          {templateScopes(template.data.form).map((scope) => (
            <ScopeSetupCard
              key={scope.list ?? ''}
              templateId={templateId}
              scope={scope}
              details={template.data}
              previewPerson={previewPerson}
              previewItem={previewItem}
            />
          ))}
        </Flex>
      ) : null}
    </Page>
  );
}
