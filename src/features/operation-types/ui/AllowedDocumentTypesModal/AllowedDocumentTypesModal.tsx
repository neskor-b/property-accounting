import { Checkbox, Modal, Typography } from 'antd';
import { useState } from 'react';
import { useDocumentTypes } from '../../../document-types';
import { useFailureToast } from '../../../../renderer/lib/notifications';

type AllowedDocumentTypesModalProps = {
  readonly open: boolean;
  readonly operationTypeName: string;
  readonly selectedIds: readonly string[];
  readonly confirmLoading: boolean;
  readonly onSubmit: (documentTypeIds: readonly string[]) => Promise<void>;
  readonly onCancel: () => void;
};

export function AllowedDocumentTypesModal({
  open,
  operationTypeName,
  selectedIds,
  confirmLoading,
  onSubmit,
  onCancel,
}: AllowedDocumentTypesModalProps) {
  const toastFailure = useFailureToast();
  // An unsaved choice is ephemeral modal state; the caller mounts it anew on every opening
  // (`key`), so the initial value does not need to be synchronised by an effect.
  const [checked, setChecked] = useState<readonly string[]>(selectedIds);
  const documentTypes = useDocumentTypes();
  const movementTypes = (documentTypes.data ?? []).filter((type) => type.causesMovement);

  return (
    <Modal
      open={open}
      title={`Допустимі підстави — ${operationTypeName}`}
      okText="Зберегти"
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() =>
        void onSubmit(checked).catch(toastFailure('Не вдалося зберегти перелік допустимих підстав'))
      }
      onCancel={onCancel}
      destroyOnHidden
    >
      {movementTypes.length === 0 ? (
        <Typography.Text type="secondary">
          Активних типів документів, які можуть бути підставою операції, ще немає. Створіть такий
          тип на вкладці «Типи документів».
        </Typography.Text>
      ) : (
        <Checkbox.Group
          value={[...checked]}
          onChange={(next) => setChecked(next as string[])}
          options={movementTypes.map((type) => ({ value: type.id, label: type.name }))}
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        />
      )}
    </Modal>
  );
}
