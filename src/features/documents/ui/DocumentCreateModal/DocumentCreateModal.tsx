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
  // A React portal (Ant Design renders `Modal` outside this component's own DOM position), so
  // `DocumentCreateForm`'s own `<form>` never nests inside the form that hosts the caller
  // (e.g. the inventory wizard) even though the caller is itself typically used inside one.
  return (
    <Modal
      open={open}
      title="Створити документ"
      width={720}
      footer={null}
      onCancel={onClose}
      destroyOnHidden
    >
      <DocumentCreateModalBody
        onCreated={onCreated}
        allowedDocumentTypeIds={allowedDocumentTypeIds}
        initialDocumentDate={initialDocumentDate}
      />
    </Modal>
  );
}

// Mounted only while the modal is open (`destroyOnHidden`), so every opening starts with a fresh
// mutation state rather than the previous attempt's.
function DocumentCreateModalBody({
  onCreated,
  allowedDocumentTypeIds,
  initialDocumentDate,
}: Pick<DocumentCreateModalProps, 'onCreated' | 'allowedDocumentTypeIds' | 'initialDocumentDate'>) {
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

  return (
    <DocumentCreateForm
      allowedDocumentTypeIds={allowedDocumentTypeIds}
      initialDocumentDate={initialDocumentDate}
      submitLabel="Створити документ"
      isSaving={creation.isPending}
      saveDocument={saveDocument}
    />
  );
}
