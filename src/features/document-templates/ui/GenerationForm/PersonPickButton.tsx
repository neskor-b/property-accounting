import { UserOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Form, Modal, Select } from 'antd';
import { useId, useState, type ReactNode } from 'react';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useResponsiblePeopleQuery } from '../../../responsible-people';
import { useInflectMutation } from '../../api/document-template-api';
import { inflectionWarningMessage, personInflectionRequest, type PersonTarget } from '../../model/template-field-kinds';

type Props = {
  readonly label: string;
  // Every person field of the section or the row: each is filled in the case of its own field.
  readonly targets: readonly PersonTarget[];
  readonly onPick: (fills: readonly { readonly index: number; readonly text: string }[]) => void;
  readonly children?: ReactNode;
};

export function PersonPickButton({ label, targets, onPick, children }: Props) {
  const { message, notification } = AntdApp.useApp();
  const selectId = useId();
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const inflect = useInflectMutation();
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<string | null>(null);
  const person = people.data?.find((candidate) => candidate.id === personId) ?? null;

  function close(): void {
    setOpen(false);
    setPersonId(null);
  }

  // One request for every field. A value the person does not have is not sent and fills an empty text.
  async function insert(): Promise<void> {
    if (person === null) return;
    const requests = targets.map((target) => personInflectionRequest(person, target));
    const sent = requests.filter((request) => request !== null);
    try {
      const inflected = sent.length === 0 ? [] : await inflect.mutateAsync(sent);
      let next = 0;
      onPick(targets.map((target, position) => ({
        index: target.index,
        text: requests[position] === null ? '' : inflected[next++].text,
      })));
      const warnings = new Set(inflected.flatMap((value, position) => {
        const text = inflectionWarningMessage({ warning: value.warning, text: sent[position].text });
        return text === null ? [] : [text];
      }));
      warnings.forEach((warning) => void message.warning(warning));
      close();
    } catch (error) {
      notification.error(failureNotification(error, 'Не вдалося відмінити значення'));
    }
  }

  return (
    <>
      <Button
        type={children ? 'default' : 'text'}
        size="small"
        icon={<UserOutlined aria-hidden="true" />}
        aria-label={label}
        onClick={() => setOpen(true)}
      >
        {children}
      </Button>
      <Modal
        title="Вибрати особу"
        open={open}
        onCancel={close}
        onOk={() => void insert()}
        width={520}
        okText="Вставити"
        cancelText="Скасувати"
        confirmLoading={inflect.isPending}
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
