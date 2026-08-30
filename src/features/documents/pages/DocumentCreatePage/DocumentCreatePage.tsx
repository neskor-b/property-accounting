import { Link } from '@tanstack/react-router';
import { Alert } from 'antd';
import { PageTitle } from '../../../../renderer/lib/components';
import { useDocumentCreation } from '../../model/useDocumentCreation';
import { DocumentCreateForm } from '../../ui/DocumentCreateForm';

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
        savedNotice={
          creation.saved ? (
            <>
              <Alert
                type="success"
                showIcon
                title="Документ створено"
                description={
                  <Link
                    to="/documents/$documentId"
                    params={{ documentId: creation.saved.document.id }}
                  >
                    Перейти до картки
                  </Link>
                }
              />
              {creation.saved.warnings.map((warning) => (
                <Alert key={warning.code} type="warning" showIcon title={warning.message} />
              ))}
            </>
          ) : undefined
        }
      />
    </section>
  );
}
