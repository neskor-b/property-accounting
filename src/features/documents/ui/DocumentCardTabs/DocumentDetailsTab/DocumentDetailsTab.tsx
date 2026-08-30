import { Alert, Flex } from 'antd';
import type { PublicError } from '../../../../../shared/contracts';
import { RendererError } from '../../../../../renderer/lib/invoke-accounting-api';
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

function documentSaveFailure(error: Error | null): PublicError | null {
  if (!error) {
    return null;
  }

  return error instanceof RendererError
    ? error.publicError
    : { code: 'INTERNAL_ERROR', message: 'Не вдалося зберегти документ' };
}

export function DocumentDetailsTab({ document }: DocumentDetailsTabProps) {
  const update = useDocumentUpdateMutation(document.id);

  async function saveDocumentDetails(values: DocumentFormValues): Promise<void> {
    await update.mutateAsync(documentFormValuesToRequest(values));
  }

  return (
    <Flex vertical gap="middle">
      <DocumentForm
        document={document}
        saveDocumentDetails={saveDocumentDetails}
        saveFailure={documentSaveFailure(update.error)}
        isSaving={update.isPending}
      />

      {(update.data?.warnings ?? []).map((warning) => (
        <Alert key={warning.code} type="warning" showIcon title={warning.message} />
      ))}
    </Flex>
  );
}
