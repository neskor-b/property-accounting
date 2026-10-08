import { zodResolver } from '@hookform/resolvers/zod';
import { EditOutlined, MoreOutlined } from '@ant-design/icons';
import {
  App as AntdApp,
  Button,
  Checkbox,
  Flex,
  Form,
  Input,
  Modal,
  Dropdown,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useId } from 'react';
import { useModalTarget } from '../../../../renderer/lib/use-modal-target';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertState, LoadingState } from '../../../../renderer/lib/components';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useFailureToast } from '../../../../renderer/lib/notifications';
import { ReferenceNameModal } from '../../../references';
import {
  useActivatePersonAttribute,
  useCreatePersonAttribute,
  useDeactivatePersonAttribute,
  useDeletePersonAttribute,
  usePersonAttributesQuery,
  useRenamePersonAttribute,
  useSetAttributeShownInTable,
} from '../../api/responsible-people-api';
import type { PersonAttributeDto } from '../../../../shared/responsible-people/contract';

type Props = {
  readonly open: boolean;
  readonly onClose: () => void;
};

const newAttributeSchema = z.object({
  name: z.string().trim().min(1, 'Назва реквізиту є обовʼязковою'),
});
type NewAttributeValues = z.infer<typeof newAttributeSchema>;

export function PersonAttributesModal({ open, onClose }: Props) {
  const toastFailure = useFailureToast();
  const { notification, modal } = AntdApp.useApp();
  const inputId = useId();
  const attributes = usePersonAttributesQuery();
  const create = useCreatePersonAttribute();
  const rename = useRenamePersonAttribute();
  const deactivate = useDeactivatePersonAttribute();
  const remove = useDeletePersonAttribute();
  const activate = useActivatePersonAttribute();
  const setShown = useSetAttributeShownInTable();
  const busy =
    create.isPending ||
    rename.isPending ||
    deactivate.isPending ||
    activate.isPending ||
    setShown.isPending ||
    remove.isPending;
  const renaming = useModalTarget<PersonAttributeDto>();
  const {
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<NewAttributeValues>({
    resolver: zodResolver(newAttributeSchema),
    defaultValues: { name: '' },
  });

  async function submitNew(values: NewAttributeValues): Promise<void> {
    try {
      await create.mutateAsync(values.name);
      reset();
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося створити реквізит');
      if (
        failure?.code === 'PERSON_ATTRIBUTE_NAME_TAKEN' ||
        failure?.code === 'PERSON_ATTRIBUTE_NAME_REQUIRED'
      ) {
        // The name is taken by a deactivated requisite: the right action is to activate it, not to create it anew.
        const folded = values.name.trim().toLocaleLowerCase('uk-UA');
        const deactivated = (attributes.data ?? []).some(
          (attribute) =>
            !attribute.isActive && attribute.name.toLocaleLowerCase('uk-UA') === folded,
        );
        const message =
          failure.code === 'PERSON_ATTRIBUTE_NAME_TAKEN' && deactivated
            ? 'Реквізит із такою назвою деактивовано — активуйте його в таблиці нижче'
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
    renaming.open(attribute);
  }

  const columns: ColumnsType<PersonAttributeDto> = [
    {
      title: 'Назва',
      render: (_, attribute) =>
        attribute.isActive ? (
          attribute.name
        ) : (
          <Typography.Text type="secondary">{attribute.name}</Typography.Text>
        ),
    },
    {
      title: 'Стан',
      width: 120,
      render: (_, attribute) => (attribute.isActive ? 'Активний' : <Tag>Неактивний</Tag>),
    },
    {
      title: 'У таблиці',
      align: 'center',
      width: 100,
      render: (_, attribute) => (
        <Checkbox
          checked={attribute.showInTable}
          disabled={busy || !attribute.isActive}
          aria-label={`Показувати «${attribute.name}» у таблиці осіб`}
          onChange={(event) =>
            void run(
              () => setShown.mutateAsync({ id: attribute.id, shown: event.target.checked }),
              'Не вдалося змінити показ реквізиту в таблиці',
            )
          }
        />
      ),
    },
    {
      title: 'Дії',
      align: 'right',
      width: 72,
      render: (_, attribute) => (
        <Dropdown
          trigger={['click']}
          disabled={busy}
          menu={{
            items: [
              { key: 'rename', label: 'Перейменувати', icon: <EditOutlined /> },
              attribute.isActive
                ? { key: 'deactivate', label: 'Деактивувати', danger: true }
                : { key: 'activate', label: 'Активувати' },
              { type: 'divider' },
              { key: 'delete', label: 'Видалити', danger: true },
            ],
            onClick: ({ key }) => {
              if (key === 'rename') openRename(attribute);
              if (key === 'activate')
                void run(
                  () => activate.mutateAsync(attribute.id),
                  'Не вдалося активувати реквізит',
                );
              if (key === 'deactivate') {
                modal.confirm({
                  title: `Деактивувати «${attribute.name}»?`,
                  content: (
                    <>
                      <Typography.Paragraph>
                        Реквізит буде приховано з форм додавання й редагування осіб та з таблиці
                        осіб. Раніше введені значення збережуться й залишаться доступними в картках
                        осіб із позначкою «неактивний».
                      </Typography.Paragraph>
                      <Typography.Paragraph style={{ marginBottom: 0 }}>
                        Деактивацію можна скасувати дією «Активувати» — збережені значення знову
                        будуть доступні для редагування. На відміну від видалення, деактивація не
                        стирає реквізит і дані осіб.
                      </Typography.Paragraph>
                    </>
                  ),
                  okText: 'Деактивувати',
                  cancelText: 'Скасувати',
                  okButtonProps: { danger: true },
                  onOk: () =>
                    deactivate.mutateAsync(attribute.id).catch((error: unknown) => {
                      toastFailure('Не вдалося деактивувати реквізит')(error);
                      throw error;
                    }),
                });
              }
              if (key === 'delete') {
                modal.confirm({
                  title: `Видалити «${attribute.name}»?`,
                  content: (
                    <>
                      <Typography.Paragraph>
                        Реквізит і всі введені для нього значення в усіх осіб буде видалено
                        назавжди. Відновити їх дією «Активувати» неможливо; створення реквізиту з
                        такою самою назвою не поверне старі значення.
                      </Typography.Paragraph>
                      <Typography.Paragraph style={{ marginBottom: 0 }}>
                        Якщо реквізит потрібно лише тимчасово прибрати, оберіть «Деактивувати» —
                        дані збережуться. Реквізит, прив’язаний до поля шаблону документа, можна
                        видалити лише після зміни цієї прив’язки.
                      </Typography.Paragraph>
                    </>
                  ),
                  okText: 'Видалити',
                  cancelText: 'Скасувати',
                  okButtonProps: { danger: true },
                  onOk: () =>
                    remove.mutateAsync(attribute.id).catch((error: unknown) => {
                      toastFailure('Не вдалося видалити реквізит')(error);
                      throw error;
                    }),
                });
              }
            },
          }}
        >
          <Button
            type="text"
            size="small"
            icon={<MoreOutlined />}
            disabled={busy}
            loading={
              (deactivate.isPending && deactivate.variables === attribute.id) ||
              (activate.isPending && activate.variables === attribute.id) ||
              (remove.isPending && remove.variables === attribute.id)
            }
            aria-label={`Дії для реквізиту «${attribute.name}»`}
          />
        </Dropdown>
      ),
    },
  ];

  return (
    <>
      <Modal
        open={open}
        title="Реквізити осіб"
        width={860}
        footer={
          <Button disabled={busy} onClick={onClose}>
            Закрити
          </Button>
        }
        onCancel={() => {
          if (!busy) onClose();
        }}
        closable={!busy}
        keyboard={!busy}
        maskClosable={!busy}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          Додаткові дані особи. Їх можна показувати в таблиці осіб і підставляти в документи з
          шаблонів.
        </Typography.Paragraph>
        <Form layout="vertical" onFinish={() => void handleSubmit(submitNew)()}>
          <Form.Item
            label="Новий реквізит"
            htmlFor={inputId}
            validateStatus={errors.name ? 'error' : undefined}
            help={errors.name?.message}
          >
            <Flex gap="small">
              <Controller
                name="name"
                control={control}
                render={({ field }) => (
                  <Input id={inputId} disabled={busy} placeholder="Назва реквізиту" {...field} />
                )}
              />
              <Button type="primary" htmlType="submit" disabled={busy} loading={create.isPending}>
                Додати
              </Button>
            </Flex>
          </Form.Item>
        </Form>
        {attributes.isLoading ? <LoadingState description="Завантаження реквізитів…" /> : null}
        {attributes.isError ? (
          <AlertState
            description={
              publicErrorOf(attributes.error, 'Не вдалося завантажити реквізити осіб')?.message
            }
          />
        ) : null}
        {attributes.isSuccess ? (
          <Table
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={[...attributes.data]}
            pagination={false}
            locale={{ emptyText: 'Реквізитів ще немає' }}
          />
        ) : null}
      </Modal>
      <ReferenceNameModal
        key={renaming.session}
        open={renaming.target !== null}
        title="Перейменувати реквізит"
        okText="Перейменувати"
        initialValue={renaming.target?.name ?? ''}
        confirmLoading={rename.isPending}
        onSubmit={async (name) => {
          if (!renaming.target) return;
          await rename.mutateAsync({ id: renaming.target.id, name });
          renaming.close();
        }}
        onCancel={renaming.close}
      />
    </>
  );
}
