import { getRouteApi } from '@tanstack/react-router';
import { Button } from 'antd';
import { FormProvider } from 'react-hook-form';
import { Page, QueryState } from '../../../../renderer/lib/components';
import type {
  DocumentTypeDto,
  DocumentTypeStatusDto,
} from '../../../../shared/document-types/contract';
import { useDocumentTypeStatuses, useDocumentTypes } from '../../api/document-type-api';
import { useDocumentTypeCardForm } from '../../model/useDocumentTypeCardForm';
import { DocumentTypeCardForm } from '../../ui/DocumentTypeCardForm';
import { DocumentTypeRecordActions } from '../../ui/DocumentTypeRecordActions';

const documentTypeCardRoute = getRouteApi('/document-types/$documentTypeId');
const subtitle = 'Картка типу документа, його рух і обов’язкові поля';

/** The document type card (§8.5): one form over the whole type, its actions in the header. */
export function DocumentTypeCardPage() {
  const { documentTypeId } = documentTypeCardRoute.useParams();
  // The same cached list the settings table reads: the configuration is dozens of rows,
  // and a separate channel for reading one type would give a second path to the same data.
  const catalog = useDocumentTypes(true);
  const route = useDocumentTypeStatuses(documentTypeId, true);
  const documentType = catalog.data?.find((type) => type.id === documentTypeId) ?? null;

  if (documentType !== null && route.data !== undefined) {
    return <LoadedCard key={documentType.id} documentType={documentType} statuses={route.data} />;
  }
  return (
    <Page
      backTo="/settings"
      backSearch={{ tab: 'document-types' }}
      title="Тип документа"
      subtitle={subtitle}
    >
      <QueryState
        query={{
          data: null,
          isLoading: catalog.isLoading || route.isLoading,
          isError: catalog.isError || route.isError,
        }}
        loading="Завантаження типу документа…"
        failed="Не вдалося завантажити тип документа"
        missing="Тип документа не знайдено"
      >
        {() => null}
      </QueryState>
    </Page>
  );
}

// The header shows the record's actions while the form is clean and the form's own once it is
// dirty, so a type is never deleted or deactivated over unsaved edits.
function LoadedCard({
  documentType,
  statuses,
}: {
  readonly documentType: DocumentTypeDto;
  readonly statuses: readonly DocumentTypeStatusDto[];
}) {
  const card = useDocumentTypeCardForm(documentType, statuses);
  return (
    <FormProvider {...card.form}>
      <Page
        stickyHeader
        backTo="/settings"
        backSearch={{ tab: 'document-types' }}
        title={documentType.name}
        subtitle={subtitle}
        actions={
          card.isDirty ? (
            <>
              <Button onClick={card.discard}>Скасувати зміни</Button>
              <Button type="primary" loading={card.isSaving} onClick={card.save}>
                Зберегти
              </Button>
            </>
          ) : (
            <DocumentTypeRecordActions documentType={documentType} />
          )
        }
      >
        <DocumentTypeCardForm onSubmit={card.save} />
      </Page>
    </FormProvider>
  );
}
