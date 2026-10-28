import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Button, Form } from 'antd';
import { FormProvider, useForm, useFormContext, useWatch } from 'react-hook-form';
import type { InventoryCardDto } from '../../../../shared/inventory/contract';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../../renderer/lib/use-follow-saved-record';
import {
  inventoryDetailsFormDefaults,
  inventoryDetailsFormSchema,
  type InventoryDetailsFormInput,
  type InventoryDetailsFormValues,
} from '../../model/inventory-form-schema';
import { FormActions } from '../../../../renderer/lib/components';
import { inventoryDetailsFailureField } from '../../model/inventory-save-failure';
import { InventoryDetailsFields } from '../InventoryDetailsFields';

type InventoryFormProps = {
  readonly inventory: InventoryCardDto;
  readonly saveInventoryDetails: (values: InventoryDetailsFormValues) => Promise<void>;
  readonly isSaving: boolean;
};

export function InventoryForm({ inventory, saveInventoryDetails, isSaving }: InventoryFormProps) {
  const form = useForm<InventoryDetailsFormInput, undefined, InventoryDetailsFormValues>({
    resolver: zodResolver(inventoryDetailsFormSchema),
    defaultValues: inventoryDetailsFormDefaults(inventory),
  });
  const {
    formState: { isDirty },
    handleSubmit,
    reset,
    setError,
  } = form;
  const followSave = useFollowSavedRecord({
    version: inventory.updatedAt,
    defaults: inventoryDetailsFormDefaults(inventory),
    isDirty,
    reset,
  });
  const applySaveFailure = useSaveFailure({ setError, message: 'Не вдалося зберегти зміни' });

  async function submitInventoryDetails(values: InventoryDetailsFormValues): Promise<void> {
    try {
      await followSave(() => saveInventoryDetails(values));
    } catch (error) {
      applySaveFailure(error, ({ code }) =>
        inventoryDetailsFailureField(code, {
          bookId: values.bookId !== null && values.bookId !== inventory.bookId,
          categoryId: values.categoryId !== null && values.categoryId !== inventory.categoryId,
          sourceId: values.sourceId !== null && values.sourceId !== inventory.sourceId,
        }),
      );
    }
  }

  function submitInventoryForm(): void {
    void handleSubmit(submitInventoryDetails)();
  }

  return (
    <FormProvider {...form}>
      <Form layout="vertical" onFinish={submitInventoryForm}>
        <InventoryDetailsFields />
        <NumberOrPriceChangeWarning inventory={inventory} />
        <FormActions status={isDirty ? 'Є незбережені зміни' : 'Змін немає'}>
          <Button
            htmlType="button"
            disabled={!isDirty || isSaving}
            onClick={() => reset(inventoryDetailsFormDefaults(inventory))}
          >
            Скасувати зміни
          </Button>
          <Button htmlType="submit" type="primary" loading={isSaving}>
            Зберегти зміни
          </Button>
        </FormActions>
      </Form>
    </FormProvider>
  );
}

// Watches the number and the price below the form root, so typing in either re-renders this
// warning alone instead of every section of the form.
function NumberOrPriceChangeWarning({ inventory }: { readonly inventory: InventoryCardDto }) {
  const { control } = useFormContext<InventoryDetailsFormInput>();
  const nomenclatureNumber = useWatch({ control, name: 'nomenclatureNumber' });
  const unitPrice = useWatch({ control, name: 'unitPrice' });
  const hasPriceOrNumberChange =
    nomenclatureNumber !== inventory.nomenclatureNumber ||
    unitPrice !== inventoryDetailsFormDefaults(inventory).unitPrice;

  return hasPriceOrNumberChange ? (
    <Alert
      type="warning"
      showIcon
      title="Історичні зв’язки та кількість не зміняться"
      description="Зміна номера оновить реквізит картки; зміна ціни перераховує її поточну вартість."
    />
  ) : null;
}
