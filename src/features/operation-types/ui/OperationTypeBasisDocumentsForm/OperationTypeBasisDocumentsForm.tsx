import { useBlocker } from '@tanstack/react-router';
import { App as AntdApp, Button, Card, Form, Typography } from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { FormActions, formFieldFor } from '../../../../renderer/lib/components';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import { useFollowSavedRecord } from '../../../../renderer/lib/use-follow-saved-record';
import { useSetBasisDocuments } from '../../api/operation-type-api';
import { compareBasisRules } from '../../lib/basis-document-order';
import { basisDocumentsFieldFor } from '../../model/basis-documents-failure';
import {
  operationTypeBasisDocumentsSchema,
  type OperationTypeBasisDocumentsValues,
} from '../../model/operation-type-create-schema';
import { BasisDocumentRulesEditor } from '../BasisDocumentRulesEditor';

const Field = formFieldFor<OperationTypeBasisDocumentsValues>();

type OperationTypeBasisDocumentsFormProps = {
  readonly operationType: OperationTypeDto;
};

/** The saved list in the editor's own order, so an untouched list is not dirty. */
function savedRules(operationType: OperationTypeDto): OperationTypeBasisDocumentsValues {
  const names = new Map(
    operationType.basisDocuments.map((rule) => [rule.documentTypeId, rule.documentTypeName]),
  );
  return {
    basisDocumentGroups: operationType.basisDocumentGroups.map(({ id, name, documentTypes }) => ({
      id,
      name,
      documentTypeIds: documentTypes.map((type) => type.documentTypeId),
    })),
    basisDocuments: operationType.basisDocuments
      .map(({ documentTypeId, required }) => ({ documentTypeId, required }))
      .sort((left, right) => compareBasisRules(left, right, (id) => names.get(id) ?? '')),
  };
}

/**
 * The «Документи-підстави» section of the operation type card. Saving writes the whole list in one
 * command; «Скасувати» returns to the saved list; leaving the screen with unsaved changes asks first.
 * An inactive type's list is read-only.
 */
export function OperationTypeBasisDocumentsForm({
  operationType,
}: OperationTypeBasisDocumentsFormProps) {
  const { modal } = AntdApp.useApp();
  const setBasisDocuments = useSetBasisDocuments();
  const defaults = savedRules(operationType);
  const form = useForm<OperationTypeBasisDocumentsValues>({
    resolver: zodResolver(operationTypeBasisDocumentsSchema),
    defaultValues: defaults,
  });
  const { isDirty } = form.formState;
  const followSave = useFollowSavedRecord({
    version: operationType.updatedAt,
    defaults,
    isDirty,
    reset: form.reset,
  });
  const groups = useWatch({ control: form.control, name: 'basisDocumentGroups' });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося зберегти перелік підстав',
  });

  useBlocker({
    disabled: !isDirty,
    // A native unload prompt would silently keep an Electron window from closing.
    enableBeforeUnload: false,
    shouldBlockFn: () =>
      new Promise<boolean>((resolve) => {
        modal.confirm({
          title: 'Зміни в документах-підставах не збережено. Вийти без збереження?',
          okText: 'Вийти',
          cancelText: 'Залишитися',
          okButtonProps: { danger: true },
          onOk: () => resolve(false),
          onCancel: () => resolve(true),
        });
      }),
  });

  async function submit(values: OperationTypeBasisDocumentsValues): Promise<void> {
    if (!operationType.isActive) return;
    try {
      await followSave(async () => {
        await setBasisDocuments.mutateAsync({
          operationTypeId: operationType.id,
          basisDocuments: values.basisDocuments,
          basisDocumentGroups: values.basisDocumentGroups,
        });
      });
    } catch (error) {
      saveFailure(error, (failure) => basisDocumentsFieldFor(failure.code));
    }
  }

  return (
    <Card title="Документи-підстави">
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
            Поля, які зʼявляться в майстрі операції цього типу
          </Typography.Paragraph>
          <Field name="basisDocuments" id="operation-type-basis-documents">
            {(field) => (
              <BasisDocumentRulesEditor
                groups={groups}
                onGroupsChange={(next) =>
                  form.setValue(
                    'basisDocumentGroups',
                    [...next].map((group) => ({
                      ...group,
                      documentTypeIds: [...group.documentTypeIds],
                    })),
                    { shouldDirty: true, shouldValidate: true },
                  )
                }
                value={field.value}
                onChange={field.onChange}
                disabled={!operationType.isActive}
              />
            )}
          </Field>
          {form.formState.errors.basisDocumentGroups ? (
            <Typography.Paragraph type="danger">
              Перевірте назви переліків і виберіть від двох типів у кожному
            </Typography.Paragraph>
          ) : null}
          <FormActions status={isDirty ? 'Є незбережені зміни' : null}>
            <Button disabled={!isDirty} onClick={() => form.reset()}>
              Скасувати
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              disabled={!isDirty || !operationType.isActive}
              loading={setBasisDocuments.isPending}
            >
              Зберегти
            </Button>
          </FormActions>
        </Form>
      </FormProvider>
    </Card>
  );
}
