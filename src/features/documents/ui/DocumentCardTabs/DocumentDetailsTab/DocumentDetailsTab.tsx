import { App as AntdApp } from 'antd';
import type { useDocumentCardQuery } from '../../../api/document-api';
import { useDocumentUpdateMutation } from '../../../api/document-api';
import {
  documentFormValuesToRequest,
  type DocumentFormValues,
} from '../../../model/document-form-schema';
import { DocumentForm } from '../../DocumentForm';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentDetailsTabProps {
  document: DocumentCardData;
}

export function DocumentDetailsTab({ document }: DocumentDetailsTabProps) {
  const { notification } = AntdApp.useApp();
  const update = useDocumentUpdateMutation(document.id);

  async function saveDocumentDetails(values: DocumentFormValues): Promise<void> {
    const saved = await update.mutateAsync(documentFormValuesToRequest(values));
    if (saved.warnings.length > 0) {
      notification.warning({
        message: 'Документ збережено з попередженням',
        description: saved.warnings.map((warning) => warning.message).join(' • '),
      });
    }
  }

  return (
    <DocumentForm
      document={document}
      saveDocumentDetails={saveDocumentDetails}
      isSaving={update.isPending}
    />
  );
}
