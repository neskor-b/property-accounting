import { Button, Flex, Modal } from 'antd';
import { FormProvider } from 'react-hook-form';
import type { DocumentTypeDto } from '../../../../shared/document-types/contract';
import { useDocumentTypeCreateForm } from '../../model/useDocumentTypeCreateForm';
import { DocumentTypeCardForm } from '../DocumentTypeCardForm';

type DocumentTypeCreateModalProps = {
  readonly open: boolean;
  /** Runs after the type is saved; a failed save stays in the window with the entered values. */
  readonly onCreated: (documentType: DocumentTypeDto) => void;
  readonly onCancel: () => void;
};

/**
 * The «Створити тип документа» window of quick creation: the type card's form, route included,
 * in a window of fixed height whose body scrolls while the buttons stay in view. Mount it with a
 * fresh `key` per opening so every opening starts empty.
 */
export function DocumentTypeCreateModal({
  open,
  onCreated,
  onCancel,
}: DocumentTypeCreateModalProps) {
  const creation = useDocumentTypeCreateForm(onCreated);
  return (
    <Modal
      open={open}
      title="Створити тип документа"
      width={960}
      centered
      onCancel={onCancel}
      destroyOnHidden
      styles={{
        container: { height: '80vh', display: 'flex', flexDirection: 'column' },
        // The scrolling body clips the focus ring of its edge fields without this inset.
        body: { flex: 1, minHeight: 0, overflowY: 'auto', paddingBlockStart: 8, paddingInline: 4 },
      }}
      footer={
        <Flex justify="end" gap={8}>
          <Button onClick={onCancel}>Скасувати</Button>
          <Button type="primary" loading={creation.isSaving} onClick={creation.save}>
            Створити
          </Button>
        </Flex>
      }
    >
      <FormProvider {...creation.form}>
        <DocumentTypeCardForm onSubmit={creation.save} />
      </FormProvider>
    </Modal>
  );
}
