import { UserOutlined } from '@ant-design/icons';
import { Button, Form, Modal, Select } from 'antd';
import { useId, useState } from 'react';
import type { ResponsiblePersonDto } from '../../../../shared/contracts';
import { useResponsiblePeopleQuery } from '../../../responsible-people';

type Props = {
  readonly label: string;
  readonly onPick: (person: ResponsiblePersonDto) => void;
};

// Every person field has its own button: it fills that field alone, in the field's own case.
export function PersonPickButton({ label, onPick }: Props) {
  const selectId = useId();
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const person = people.data?.find((candidate) => candidate.id === personId) ?? null;

  function close(): void {
    setOpen(false);
    setPersonId(null);
  }

  function insert(): void {
    if (person === null) return;
    onPick(person);
    close();
  }

  return (
    <>
      <Button icon={<UserOutlined aria-hidden="true" />} aria-label={label} onClick={() => setOpen(true)} />
      <Modal
        title="Вибрати особу"
        open={open}
        onCancel={close}
        onOk={insert}
        width={520}
        okText="Вставити"
        cancelText="Скасувати"
        okButtonProps={{ disabled: person === null }}
      >
        <Form layout="vertical">
          <Form.Item label="Особа" htmlFor={selectId} style={{ marginBottom: 0 }}>
            <Select
              id={selectId}
              showSearch={{ optionFilterProp: 'label' }}
              placeholder="Оберіть особу"
              loading={people.isLoading}
              value={personId}
              onChange={setPersonId}
              options={(people.data ?? []).map((candidate) => ({ value: candidate.id, label: candidate.name }))}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
