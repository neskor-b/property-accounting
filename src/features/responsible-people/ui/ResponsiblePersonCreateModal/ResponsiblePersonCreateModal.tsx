import { Modal } from 'antd';
import { ResponsiblePersonForm } from '../ResponsiblePersonForm';

type Props = {
  readonly onSaved: (personId: string) => void;
  readonly onCancel: () => void;
};

/** Creates a person without navigating away. Mount only while open; onSaved runs after persistence and cache refresh. */
export function ResponsiblePersonCreateModal({ onSaved, onCancel }: Props) {
  return (
    <Modal
      width={800}
      open
      title="Створити відповідальну особу"
      closable={false}
      keyboard={false}
      footer={null}
    >
      <ResponsiblePersonForm person={null} onSaved={onSaved} onCancel={onCancel} />
    </Modal>
  );
}
