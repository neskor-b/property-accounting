import { useNavigate } from '@tanstack/react-router';
import { Button } from 'antd';
import { FormProvider } from 'react-hook-form';
import { Page } from '../../../../renderer/lib/components';
import { useDocumentTypeCreateForm } from '../../model/useDocumentTypeCreateForm';
import { DocumentTypeCardForm } from '../../ui/DocumentTypeCardForm';

/** The «Новий тип документа» screen (§8.5): the card's form; after creation the card opens. */
export function DocumentTypeCreatePage() {
  const navigate = useNavigate();
  const creation = useDocumentTypeCreateForm((created) =>
    navigate({ to: '/document-types/$documentTypeId', params: { documentTypeId: created.id } }),
  );
  return (
    <FormProvider {...creation.form}>
      <Page
        stickyHeader
        backTo="/settings"
        backSearch={{ tab: 'document-types' }}
        title="Новий тип документа"
        subtitle="Назва, підстава операції, обовʼязкові реквізити й маршрут статусів"
        actions={
          <>
            <Button
              onClick={() => void navigate({ to: '/settings', search: { tab: 'document-types' } })}
            >
              Скасувати
            </Button>
            <Button type="primary" loading={creation.isSaving} onClick={creation.save}>
              Створити
            </Button>
          </>
        }
      >
        <DocumentTypeCardForm onSubmit={creation.save} />
      </Page>
    </FormProvider>
  );
}
