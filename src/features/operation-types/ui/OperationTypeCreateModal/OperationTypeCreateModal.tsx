import { useId } from 'react';
import { Button, Flex, Modal } from 'antd';
import type { OperationTypeCreateValues } from '../../model/operation-type-create-schema';
import { OperationTypeCreateForm } from '../OperationTypeCreateForm';

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  /** The mechanism the caller needs; the user cannot change it in the window. */
  readonly fixedPrimitive: OperationTypeCreateValues['primitive'];
  readonly confirmLoading: boolean;
  /** Saves the type; a rejection stays in the window with the entered values. */
  readonly onSubmit: (values: OperationTypeCreateValues) => Promise<void>;
  readonly onCancel: () => void;
};

/**
 * The «Створити тип операції» window of quick creation (§5.1.1): the create form with a fixed
 * mechanism, in a window of fixed height whose body scrolls while the buttons stay in view.
 */
export function OperationTypeCreateModal({
  open,
  fixedPrimitive,
  confirmLoading,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const formId = useId();
  return (
    <Modal
      open={open}
      title="Створити тип операції"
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
          <Button type="primary" htmlType="submit" form={formId} loading={confirmLoading}>
            Створити
          </Button>
        </Flex>
      }
    >
      <OperationTypeCreateForm
        layout="modal"
        formId={formId}
        fixedPrimitive={fixedPrimitive}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}
