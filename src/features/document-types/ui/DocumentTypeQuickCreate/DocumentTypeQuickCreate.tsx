import { PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { DocumentTypeCreateModal } from '../DocumentTypeCreateModal';

type DocumentTypeQuickCreateProps = {
  readonly onCreated: (documentType: DocumentTypeDto) => void;
};

/**
 * A «Створити тип документа» button with the type's create window, for a screen that needs a
 * document type without sending the user to settings (§8.7). The window configures the status
 * route too. `onCreated` runs after the type is saved; a failed save stays in the window.
 */
export function DocumentTypeQuickCreate({ onCreated }: DocumentTypeQuickCreateProps) {
  const creationModal = useModalTarget<true>();

  return (
    <>
      <Button icon={<PlusOutlined />} onClick={() => creationModal.open(true)}>
        Створити тип документа
      </Button>
      <DocumentTypeCreateModal
        key={creationModal.session}
        open={creationModal.target !== null}
        onCreated={(created) => {
          creationModal.close();
          onCreated(created);
        }}
        onCancel={creationModal.close}
      />
    </>
  );
}
