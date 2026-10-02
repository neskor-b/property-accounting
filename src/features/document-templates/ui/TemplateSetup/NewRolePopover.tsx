import { PlusOutlined } from '@ant-design/icons';
import { Button, Flex, Input, Popover } from 'antd';
import { useState } from 'react';

type Props = {
  readonly fieldName: string;
  readonly disabled: boolean;
  // Resolves when the field took the new role; a failure is reported by the caller and keeps the popover open.
  readonly onCreate: (name: string) => Promise<boolean>;
};

export function NewRolePopover({ fieldName, disabled, onCreate }: Props) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  async function create(): Promise<void> {
    if (name.trim() === '') return;
    if (await onCreate(name)) {
      setOpen(false);
      setName('');
    }
  }

  return (
    <Popover
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      title="Нова роль"
      content={
        <Flex gap="small">
          <Input
            aria-label={`Назва нової ролі для «${fieldName}»`}
            placeholder="Назва ролі"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onPressEnter={() => void create()}
          />
          <Button type="primary" disabled={name.trim() === ''} onClick={() => void create()}>Створити</Button>
        </Flex>
      }
    >
      <Button icon={<PlusOutlined aria-hidden="true" />} disabled={disabled} aria-label={`Нова роль для «${fieldName}»`} />
    </Popover>
  );
}
