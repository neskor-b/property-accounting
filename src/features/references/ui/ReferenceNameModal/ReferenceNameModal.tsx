import { Alert, Input, Modal } from 'antd';
import { useId, useState } from 'react';

type ReferenceNameModalProps = {
  readonly open: boolean;
  readonly title: string;
  readonly okText: string;
  // '' for creation; a caller renaming an existing entry passes its current name.
  readonly initialValue?: string;
  readonly confirmLoading: boolean;
  // null when the last submission has not failed; rendered as an Alert otherwise (§9). The modal
  // never clears the typed name on a refusal — the caller controls `open`/closing on success.
  readonly errorMessage: string | null;
  readonly onSubmit: (name: string) => void;
  readonly onCancel: () => void;
};

// Shared by every screen that names a reference entry: creation from a select field, creation and
// renaming from the settings table. It knows nothing about the reference kind or the mutation
// that saves the name — the caller supplies both through props.
export function ReferenceNameModal({
  open,
  title,
  okText,
  initialValue = '',
  confirmLoading,
  errorMessage,
  onSubmit,
  onCancel,
}: ReferenceNameModalProps) {
  const [name, setName] = useState(initialValue);
  const inputId = useId();

  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      cancelText="Скасувати"
      confirmLoading={confirmLoading}
      onOk={() => onSubmit(name)}
      onCancel={onCancel}
      destroyOnHidden
    >
      <label htmlFor={inputId}>Назва</label>
      <Input id={inputId} value={name} onChange={(event) => setName(event.target.value)} />
      {errorMessage ? <Alert type="error" showIcon title={errorMessage} /> : null}
    </Modal>
  );
}
