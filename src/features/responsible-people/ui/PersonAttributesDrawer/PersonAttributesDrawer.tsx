import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDownOutlined, ArrowUpOutlined, EditOutlined } from '@ant-design/icons';
import { App as AntdApp, Button, Checkbox, Drawer, Empty, Flex, Form, Input, Popconfirm, Space, Tag, Tooltip, Typography } from 'antd';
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
  usePersonAttributesQuery,
  useRenamePersonAttribute,
  useSetAttributeShownInTable,
} from '../../api/responsible-people-api';
import styles from './PersonAttributesDrawer.module.css';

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
          ? 'Реквізит із такою назвою деактивовано — активуйте його в розділі «Неактивні»'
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

  const active = (attributes.data ?? []).filter((attribute) => attribute.isActive);
  const inactive = (attributes.data ?? []).filter((attribute) => !attribute.isActive);

  const renameButton = (attribute: PersonAttributeDto) => (
    <Tooltip title="Перейменувати">
      <Button type="text" size="small" icon={<EditOutlined aria-hidden="true" />} aria-label={`Перейменувати «${attribute.name}»`} onClick={() => openRename(attribute)} />
    </Tooltip>
  );

  return (
    <>
      <Drawer rootClassName={styles.drawer} open={open} title="Реквізити осіб" size={520} onClose={onClose} closable={{ 'aria-label': 'Закрити' }} destroyOnHidden>
        <Typography.Paragraph type="secondary">
          Довільні дані особи — звання, посада, табельний номер. Порядок тут задає порядок колонок у таблиці осіб.
        </Typography.Paragraph>
        <Form layout="vertical" onFinish={() => void handleSubmit(submitNew)()}>
          <Form.Item label="Новий реквізит" htmlFor={inputId} validateStatus={errors.name ? 'error' : undefined} help={errors.name?.message}>
            <Flex gap="small">
              <Controller name="name" control={control} render={({ field }) => <Input id={inputId} placeholder="Наприклад, «Звання»" {...field} />} />
              <Button type="primary" htmlType="submit" loading={create.isPending}>Додати</Button>
            </Flex>
          </Form.Item>
        </Form>

        {attributes.isLoading ? <LoadingState description="Завантаження реквізитів…" /> : null}
        {attributes.isError ? <AlertState description={publicErrorOf(attributes.error, 'Не вдалося завантажити реквізити осіб')?.message} /> : null}
        {attributes.isSuccess ? (
          <>
            <Typography.Title level={5}>Активні · {active.length}</Typography.Title>
            {active.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Активних реквізитів ще немає" /> : null}
            {active.map((attribute, index) => (
              <div key={attribute.id} className={styles.row}>
                <Flex vertical gap={4} className={styles.name}>
                  <Typography.Text strong>{attribute.name}</Typography.Text>
                  <Checkbox
                    checked={attribute.showInTable}
                    onChange={(event) => void run(() => setShown.mutateAsync({ id: attribute.id, shown: event.target.checked }), 'Не вдалося змінити показ реквізиту в таблиці')}
                  >
                    Показувати в таблиці
                  </Checkbox>
                </Flex>
                <Space size={4}>
                  <Tooltip title="Вище">
                    <Button
                      size="small" icon={<ArrowUpOutlined aria-hidden="true" />} aria-label={`Перемістити «${attribute.name}» вище`} disabled={index === 0}
                      onClick={() => void run(() => move.mutateAsync({ id: attribute.id, direction: 'UP' }), 'Не вдалося перемістити реквізит')}
                    />
                  </Tooltip>
                  <Tooltip title="Нижче">
                    <Button
                      size="small" icon={<ArrowDownOutlined aria-hidden="true" />} aria-label={`Перемістити «${attribute.name}» нижче`} disabled={index === active.length - 1}
                      onClick={() => void run(() => move.mutateAsync({ id: attribute.id, direction: 'DOWN' }), 'Не вдалося перемістити реквізит')}
                    />
                  </Tooltip>
                  {renameButton(attribute)}
                  <Popconfirm
                    title={`Деактивувати «${attribute.name}»?`}
                    description="Значення в осіб збережуться, реквізит можна буде активувати знову."
                    okText="Деактивувати"
                    cancelText="Скасувати"
                    onConfirm={() => void run(() => deactivate.mutateAsync(attribute.id), 'Не вдалося деактивувати реквізит')}
                  >
                    <Button size="small" danger>Деактивувати</Button>
                  </Popconfirm>
                </Space>
              </div>
            ))}

            {inactive.length > 0 ? (
              <>
                <Typography.Title level={5} style={{ marginTop: 24 }}>Неактивні · {inactive.length}</Typography.Title>
                {inactive.map((attribute) => (
                  <div key={attribute.id} className={styles.row}>
                    <Flex gap="small" align="center" className={styles.name}>
                      <Typography.Text type="secondary">{attribute.name}</Typography.Text>
                      <Tag>Неактивний</Tag>
                    </Flex>
                    <Space size={4}>
                      {renameButton(attribute)}
                      <Button
                        size="small"
                        type="primary"
                        ghost
                        loading={activate.isPending && activate.variables === attribute.id}
                        onClick={() => void run(() => activate.mutateAsync(attribute.id), 'Не вдалося активувати реквізит')}
                      >
                        Активувати
                      </Button>
                    </Space>
                  </div>
                ))}
              </>
            ) : null}
          </>
        ) : null}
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
