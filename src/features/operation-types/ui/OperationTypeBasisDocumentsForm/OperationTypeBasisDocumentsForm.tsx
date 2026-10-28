import { createContext, useContext, type ReactNode } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { App as AntdApp, Button, Card, Form, Typography } from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { OperationTypeDto } from '../../../../shared/operation-types/contract';
import { formFieldFor } from '../../../../renderer/lib/components';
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
  readonly children: ReactNode;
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
 * DOM-free owner shared by the type card's page header and basis section. Saving writes both
 * requirement sets in one command; «Скасувати» returns to the saved list; leaving the screen with unsaved changes asks first.
 * An inactive type's list is read-only.
 */
export function OperationTypeBasisDocumentsForm({
  operationType,
  children,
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
    <BasisFormContext
      value={{
        form,
        operationType,
        groups,
        isDirty,
        isSaving: setBasisDocuments.isPending,
        submit,
      }}
    >
      {children}
    </BasisFormContext>
  );
}

type BasisFormState = {
  readonly form: ReturnType<typeof useForm<OperationTypeBasisDocumentsValues>>;
  readonly operationType: OperationTypeDto;
  readonly groups: OperationTypeBasisDocumentsValues['basisDocumentGroups'];
  readonly isDirty: boolean;
  readonly isSaving: boolean;
  readonly submit: (values: OperationTypeBasisDocumentsValues) => Promise<void>;
};
const BasisFormContext = createContext<BasisFormState | null>(null);
function useBasisForm(): BasisFormState {
  const state = useContext(BasisFormContext);
  if (!state) throw new Error('Форма підстав недоступна');
  return state;
}

/** Page header actions for the basis transaction, supplied by the feature-owned form context. */
export function OperationTypeBasisActions() {
  const { form, operationType, isDirty, isSaving, submit } = useBasisForm();
  return (
    <>
      <Button disabled={!isDirty} onClick={() => form.reset()}>
        Скасувати
      </Button>
      <Button
        type="primary"
        disabled={!isDirty || !operationType.isActive}
        loading={isSaving}
        onClick={() => void form.handleSubmit(submit)()}
      >
        Зберегти
      </Button>
    </>
  );
}

/** The basis section uses the page's form owner; save/cancel remain in the page header. */
export function OperationTypeBasisSection() {
  const { form, operationType, groups, isDirty, submit } = useBasisForm();
  return (
    <Card styles={{ body: { padding: 16 } }}>
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          <Field name="basisDocuments" id="operation-type-basis-documents" spacing="none">
            {(field) => (
              <BasisDocumentRulesEditor
                groups={groups}
                onGroupsChange={(next) =>
                  form.setValue(
                    'basisDocumentGroups',
                    next.map((group) => ({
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
          {isDirty ? <Typography.Text type="secondary">Є незбережені зміни</Typography.Text> : null}
        </Form>
      </FormProvider>
    </Card>
  );
}
