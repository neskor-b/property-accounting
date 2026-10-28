import { PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { useCreateDocumentType } from '../../api/document-type-api';
import { DocumentTypeCreateModal } from '../DocumentTypeCreateModal';

type DocumentTypeQuickCreateProps = {
  readonly onCreated: (documentType: DocumentTypeDto) => void;
};

/**
 * A «Створити тип документа» button with the type's create dialog, for a screen that needs a
 * document type without sending the user to settings (§8.7). `onCreated` runs after the type is
 * saved; a failed save stays in the dialog. The status route is still set on the type's card.
 */
export function DocumentTypeQuickCreate({ onCreated }: DocumentTypeQuickCreateProps) {
  const creation = useCreateDocumentType();
  const creationModal = useModalTarget<true>();

  return (
    <>
      <Button
        icon={<PlusOutlined />}
        onClick={() => {
          creation.reset();
          creationModal.open(true);
        }}
      >
        Створити тип документа
      </Button>
      <DocumentTypeCreateModal
        key={creationModal.session}
        open={creationModal.target !== null}
        confirmLoading={creation.isPending}
        onSubmit={async (values) => {
          const created = await creation.mutateAsync(values);
          creationModal.close();
          onCreated(created);
        }}
        onCancel={creationModal.close}
      />
    </>
  );
}
