import { PageTitle } from '../../../renderer/lib/components';
import { useDocumentCreation } from '../model/useDocumentCreation';
import { DocumentCreateForm } from '../ui/DocumentCreateForm';

export function DocumentCreatePage() {
  const creation = useDocumentCreation();
  return (
    <section aria-labelledby="document-create-title">
      <PageTitle id="document-create-title" fallbackTo="/documents">
        Створення документа
      </PageTitle>
      <DocumentCreateForm
        submitLabel="Створити документ"
        saveFailure={creation.saveFailure}
        isSaving={creation.isSaving}
        saveDocument={creation.saveDocument}
      />
    </section>
  );
}
