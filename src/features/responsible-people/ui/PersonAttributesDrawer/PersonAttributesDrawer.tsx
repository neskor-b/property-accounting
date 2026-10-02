import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, UndoOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Checkbox, Drawer, Flex, Form, Input, List, Popconfirm, Tag, Tooltip } from 'antd';
import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import type { PersonAttributeDto } from '../../../../shared/contracts';
import { ReferenceNameModal } from '../../../references';
import {
  useActivatePersonAttribute,
  useCreatePersonAttribute,
  useDeactivatePersonAttribute,
  useMovePersonAttribute,
  useRenamePersonAttribute,
  useSetAttributeShownInTable,
  usePersonAttributesQuery,
} from '../../api/responsible-people-api';

type Props = {
  readonly open: boolean;
  readonly onClose: () => void;
};

const newAttributeSchema = z.object({ name: z.string().trim().min(1, 'Назва реквізиту є обовʼязковою') });
type NewAttributeValues = z.infer<typeof newAttributeSchema>;

export function PersonAttributesDrawer({ open, onClose }: Props) {
  const { notification } = AntdApp.useApp();
  const inputId = useId();
  const attributes = usePersonAttributesQuery();
  const create = useCreatePersonAttribute();
  const rename = useRenamePersonAttribute();
  const move = useMovePersonAttribute();
  const deactivate = useDeactivatePersonAttribute();
  const activate = useActivatePersonAttribute();
  const setShown = useSetAttributeShownInTable();
  const [renaming, setRenaming] = useState<PersonAttributeDto | null>(null);
  // ReferenceNameModal не скидає введене між відкриттями; новий key монтує його наново (див. його коментар).
  const [renameSession, setRenameSession] = useState(0);
  const { control, handleSubmit, reset, setError, formState: { errors } } = useForm<NewAttributeValues>({
    resolver: zodResolver(newAttributeSchema),
    defaultValues: { name: '' },
  });

  async function submitNew(values: NewAttributeValues): Promise<void> {
    try {
      await create.mutateAsync(values.name);
      reset();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити реквізит');
      if (failure?.code === 'PERSON_ATTRIBUTE_NAME_TAKEN' || failure?.code === 'PERSON_ATTRIBUTE_NAME_REQUIRED') {
        // Назва зайнята деактивованим реквізитом: правильна дія — активувати його, а не створювати наново.
        const folded = values.name.trim().toLocaleLowerCase('uk-UA');
        const deactivated = (attributes.data ?? []).some((attribute) => !attribute.isActive && attribute.name.toLocaleLowerCase('uk-UA') === folded);
        const message = failure.code === 'PERSON_ATTRIBUTE_NAME_TAKEN' && deactivated
          ? 'Реквізит із такою назвою деактивовано — активуйте його в списку вище'
          : failure.message;
        setError('name', { type: 'server', message }, { shouldFocus: true });
        return;
      }
      notification.error(failureNotification(error, 'Не вдалося створити реквізит'));
    }
  }

  async function run(action: () => Promise<unknown>, failureMessage: string): Promise<void> {
    try {
      await action();
    } catch (error) {
      notification.error(failureNotification(error, failureMessage));
    }
  }

  function openRename(attribute: PersonAttributeDto): void {
    rename.reset();
    setRenameSession((session) => session + 1);
    setRenaming(attribute);
  }

  const list = attributes.data ?? [];

  return (
    <>
    <Drawer open={open} title="Реквізити осіб" size={480} onClose={onClose} destroyOnHidden>
      {attributes.isLoading ? <LoadingState description="Завантаження реквізитів…" /> : null}
      {attributes.isError ? (
        <AlertState description={publicErrorOf(attributes.error, 'Не вдалося завантажити реквізити осіб')?.message} />
      ) : null}
      {attributes.isSuccess ? (
        <List
          size="small"
          locale={{ emptyText: 'Реквізитів ще немає' }}
          dataSource={[...list]}
          renderItem={(attribute, index) => (
            <List.Item
              actions={[
                <Checkbox
                  key="shown"
                  checked={attribute.showInTable}
                  onChange={(event) => void run(() => setShown.mutateAsync({ id: attribute.id, shown: event.target.checked }), 'Не вдалося змінити показ реквізиту в таблиці')}
                  aria-label={`Показувати «${attribute.name}» у таблиці`}
                >
                  У таблиці
                </Checkbox>,
                <Tooltip key="up" title="Вище">
                  <Button
                    type="text" size="small" icon={<ArrowUpOutlined aria-hidden="true" />}
                    aria-label={`Перемістити «${attribute.name}» вище`} disabled={index === 0}
                    onClick={() => void run(() => move.mutateAsync({ id: attribute.id, direction: 'UP' }), 'Не вдалося перемістити реквізит')}
                  />
                </Tooltip>,
                <Tooltip key="down" title="Нижче">
                  <Button
                    type="text" size="small" icon={<ArrowDownOutlined aria-hidden="true" />}
                    aria-label={`Перемістити «${attribute.name}» нижче`} disabled={index === list.length - 1}
                    onClick={() => void run(() => move.mutateAsync({ id: attribute.id, direction: 'DOWN' }), 'Не вдалося перемістити реквізит')}
                  />
                </Tooltip>,
                <Tooltip key="rename" title="Перейменувати">
                  <Button
                    type="text" size="small" icon={<EditOutlined aria-hidden="true" />}
                    aria-label={`Перейменувати «${attribute.name}»`} onClick={() => openRename(attribute)}
                  />
                </Tooltip>,
                attribute.isActive ? (
                  <Popconfirm
                    key="deactivate"
                    title={`Деактивувати «${attribute.name}»?`}
                    description="Значення в осіб збережуться."
                    okText="Деактивувати"
                    cancelText="Скасувати"
                    onConfirm={() => void run(() => deactivate.mutateAsync(attribute.id), 'Не вдалося деактивувати реквізит')}
                  >
                    <Button type="text" size="small" danger icon={<DeleteOutlined aria-hidden="true" />} aria-label={`Деактивувати «${attribute.name}»`} />
                  </Popconfirm>
                ) : (
                  <Tooltip key="activate" title="Активувати">
                    <Button
                      type="text" size="small" icon={<UndoOutlined aria-hidden="true" />}
                      aria-label={`Активувати «${attribute.name}»`}
                      onClick={() => void run(() => activate.mutateAsync(attribute.id), 'Не вдалося активувати реквізит')}
                    />
                  </Tooltip>
                ),
              ].filter((action) => action !== null)}
            >
              <Flex gap="small" align="center">
                {attribute.name}
                {attribute.isActive ? null : <Tag>Неактивний</Tag>}
              </Flex>
            </List.Item>
          )}
        />
      ) : null}
      <Form layout="vertical" onFinish={() => void handleSubmit(submitNew)()} style={{ marginTop: 16 }}>
        <Form.Item label="Новий реквізит" htmlFor={inputId} validateStatus={errors.name ? 'error' : undefined} help={errors.name?.message}>
          <Flex gap="small">
            <Controller name="name" control={control} render={({ field }) => <Input id={inputId} {...field} />} />
            <Button type="primary" htmlType="submit" loading={create.isPending}>Додати</Button>
          </Flex>
        </Form.Item>
      </Form>
    </Drawer>
      <ReferenceNameModal
        key={renameSession}
        open={renaming !== null}
        title="Перейменувати реквізит"
        okText="Перейменувати"
        initialValue={renaming?.name ?? ''}
        confirmLoading={rename.isPending}
        onSubmit={async (name) => {
          if (!renaming) return;
          await rename.mutateAsync({ id: renaming.id, name });
          setRenaming(null);
        }}
        onCancel={() => setRenaming(null)}
      />
    </>
  );
}
