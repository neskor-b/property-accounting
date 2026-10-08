import { App as AntdApp, Modal } from 'antd';
import type { DocumentDto } from '../../../../shared/contracts';
import type { DocumentCreateRequest } from '../../../../shared/schemas';
import { useDocumentCreateMutation } from '../../api/document-api';
import { DocumentCreateForm } from '../DocumentCreateForm';

type DocumentCreateModalProps = {
  readonly open: boolean;
  readonly onClose: () => void;
  // Called once the document exists; the caller decides what the new document is for (select it,
  // attach it) and closes the modal.
  readonly onCreated: (document: DocumentDto) => void;
  // undefined means every active type.
  readonly allowedDocumentTypeIds?: readonly string[];
  readonly initialDocumentDate?: string;
};

/**
 * The one place a document is created in a modal: the basis-document field and the inventory
 * card's documents tab open the same form, so a possible duplicate is reported the same way.
 */
export function DocumentCreateModal({
  open,
  onClose,
  onCreated,
  allowedDocumentTypeIds,
  initialDocumentDate,
}: DocumentCreateModalProps) {
  const { notification } = AntdApp.useApp();
  const creation = useDocumentCreateMutation();

  async function saveDocument(request: DocumentCreateRequest): Promise<void> {
    const result = await creation.mutateAsync(request);
    if (result.warnings.length > 0) {
      notification.warning({
        message: 'Документ створено з попередженням',
        description: result.warnings.map((warning) => warning.message).join(' • '),
      });
    }
    onCreated(result.document);
  }

  // The portal keeps the document form outside the caller's form. Mutation state
  // belongs here so every dismissal path can be blocked while creation is pending.
  return (
    <Modal
      open={open}
      title="Створити документ"
      width={720}
      footer={null}
      closable={!creation.isPending}
      keyboard={!creation.isPending}
      maskClosable={!creation.isPending}
      onCancel={() => {
        if (!creation.isPending) onClose();
      }}
      destroyOnHidden
    >
      <DocumentCreateForm
        allowedDocumentTypeIds={allowedDocumentTypeIds}
        initialDocumentDate={initialDocumentDate}
        submitLabel="Створити документ"
        isSaving={creation.isPending}
        saveDocument={saveDocument}
      />
    </Modal>
  );
}
