import { Card } from 'antd';
import { Page } from '../../../../renderer/lib/components';
import { useDocumentCreation } from '../../model/useDocumentCreation';
import { DocumentCreateForm } from '../../ui/DocumentCreateForm';

export function DocumentCreatePage() {
  const creation = useDocumentCreation();
  return (
    <Page
      backTo="/documents"
      title="Створення документа"
      subtitle="Створення нового документа й прив’язка до облікового запису"
    >
      <Card>
        <DocumentCreateForm
          submitLabel="Створити документ"
          isSaving={creation.isSaving}
          saveDocument={creation.saveDocument}
        />
      </Card>
    </Page>
  );
}
