import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Button, Flex, Form, Modal } from 'antd';
import { formModalProps } from '../../../../renderer/lib/form-modal';
import { FormProvider, useForm } from 'react-hook-form';
import type { InventorySummaryDto } from '../../../../shared/inventory/contract';
import { generateAccountingNumber } from '../../../../renderer/lib/generate-accounting-number';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useInventoryCreateMutation } from '../../api/inventory-api';
import { inventoryCardOnlyRequestFrom } from '../../model/inventory-form-request';
import {
  emptyInventoryDetails,
  inventoryDetailsFormSchema,
  type InventoryDetailsFormInput,
  type InventoryDetailsFormValues,
} from '../../model/inventory-form-schema';
import { inventoryDetailsFailureField } from '../../model/inventory-save-failure';
import { InventoryDetailsFields } from '../InventoryDetailsFields';

type InventoryCardCreateModalProps = {
  readonly open: boolean;
  /** Runs after the card is saved; a refused save stays in the window with the entered values. */
  readonly onCreated: (card: InventorySummaryDto) => void;
  readonly onCancel: () => void;
};

/**
 * The «Створити картку майна» window of quick creation: the creation screen's requisites, always a
 * card without balance (§8.2.1 «Поки лише картка»), in a window of fixed height whose body scrolls
 * while the buttons stay in view. Mount it with a fresh `key` per opening.
 */
export function InventoryCardCreateModal({
  open,
  onCreated,
  onCancel,
}: InventoryCardCreateModalProps) {
  const { notification } = AntdApp.useApp();
  const creation = useInventoryCreateMutation();
  const form = useForm<InventoryDetailsFormInput, undefined, InventoryDetailsFormValues>({
    resolver: zodResolver(inventoryDetailsFormSchema),
    defaultValues: emptyInventoryDetails,
  });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося створити картку майна',
  });

  async function submit(values: InventoryDetailsFormValues): Promise<void> {
    try {
      const card = await creation.mutateAsync(inventoryCardOnlyRequestFrom(values));
      notification.success({
        key: 'inventory-card-created',
        message: 'Картку створено',
        description: `${card.nomenclatureNumber} · ${card.name}`,
      });
      onCreated(card);
    } catch (error) {
      saveFailure(error, ({ code }) =>
        inventoryDetailsFailureField(code, {
          bookId: values.bookId !== null,
          categoryId: values.categoryId !== null,
          sourceId: values.sourceId !== null,
        }),
      );
    }
  }
  const save = () => void form.handleSubmit(submit)();

  return (
    <Modal
      open={open}
      title="Створити картку майна"
      {...formModalProps}
      onCancel={onCancel}
      destroyOnHidden
      footer={
        <Flex justify="end" gap={8}>
          <Button onClick={onCancel}>Скасувати</Button>
          <Button type="primary" loading={creation.isPending} onClick={save}>
            Створити картку
          </Button>
        </Flex>
      }
    >
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={save}>
          <InventoryDetailsFields
            titlePlacement="top"
            onGenerateNomenclatureNumber={() =>
              form.setValue('nomenclatureNumber', generateAccountingNumber('INVENTORY'), {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          />
        </Form>
      </FormProvider>
    </Modal>
  );
}
