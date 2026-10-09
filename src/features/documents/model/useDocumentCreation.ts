import { useNavigate } from '@tanstack/react-router';
import { App as AntdApp } from 'antd';
import type { DocumentCreateRequest } from '../../../shared/documents/contract';
import { useDocumentCreateMutation } from '../api/document-api';

/**
 * Navigation is the normal ending (§8.4: the created document opens as a card). A warning is
 * emitted through the application-level notification context before navigation, so it stays
 * visible without turning the form into a second owner of the saved result.
 */
export function useDocumentCreation() {
  const { notification } = AntdApp.useApp();
  const navigate = useNavigate();
  const create = useDocumentCreateMutation();

  async function saveDocument(request: DocumentCreateRequest): Promise<void> {
    const result = await create.mutateAsync(request);
    if (result.warnings.length > 0) {
      notification.warning({
        message: 'Документ створено з попередженням',
        description: result.warnings.map((warning) => warning.message).join(' • '),
      });
    } else {
      notification.success({ message: 'Документ створено' });
    }
    await navigate({ to: '/documents/$documentId', params: { documentId: result.document.id } });
  }

  return {
    isSaving: create.isPending,
    saveDocument,
  };
}
