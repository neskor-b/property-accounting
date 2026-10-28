import { Flex, Form, Input, Modal, Radio, Typography } from 'antd';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { formFieldFor, FormSection } from '../../../../renderer/lib/components';
import { useSaveFailure } from '../../../../renderer/lib/notifications';
import {
  primitiveGroups,
  primitiveHint,
  primitiveLabel,
} from '../../../../renderer/lib/primitive-label';
import {
  operationTypeCreateSchema,
  type OperationTypeCreateValues,
} from '../../model/operation-type-create-schema';
import { basisDocumentsFieldFor } from '../../model/basis-documents-failure';
import { BasisDocumentRulesEditor } from '../BasisDocumentRulesEditor';
import styles from './OperationTypeCreateModal.module.css';

const Field = formFieldFor<OperationTypeCreateValues>();

type OperationTypeCreateModalProps = {
  readonly open: boolean;
  /** When set, the mechanism is preselected and cannot be changed. */
  readonly fixedPrimitive?: OperationTypeCreateValues['primitive'];
  readonly confirmLoading: boolean;
  /** Saves the type; a rejection stays in the dialog with the entered values. */
  readonly onSubmit: (values: OperationTypeCreateValues) => Promise<void>;
  readonly onCancel: () => void;
};

/**
 * The «Створити тип операції» window (§5.1.1): name, mechanism and basis list in three sections.
 * Used by the settings list and by quick creation, which fixes the mechanism.
 */
export function OperationTypeCreateModal({
  open,
  fixedPrimitive,
  confirmLoading,
  onSubmit,
  onCancel,
}: OperationTypeCreateModalProps) {
  const form = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(operationTypeCreateSchema),
    defaultValues: {
      name: '',
      primitive: fixedPrimitive ?? 'INCOMING',
      basisDocuments: [],
      basisDocumentGroups: [],
    },
  });
  const groups = useWatch({ control: form.control, name: 'basisDocumentGroups' });
  const saveFailure = useSaveFailure({
    setError: form.setError,
    message: 'Не вдалося створити тип операції',
  });

  async function submit(values: OperationTypeCreateValues): Promise<void> {
    try {
      await onSubmit(values);
    } catch (error) {
      saveFailure(error, ({ code }) =>
        code === 'OPERATION_TYPE_NAME_TAKEN' ? 'name' : basisDocumentsFieldFor(code),
      );
    }
  }

  return (
    <Modal
      open={open}
      title="Створити тип операції"
      okText="Створити"
      cancelText="Скасувати"
      width={760}
      confirmLoading={confirmLoading}
      onOk={() => void form.handleSubmit(submit)()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          <FormSection title="Назва">
            <Field name="name" id="operation-type-name" spacing="none">
              {(field) => (
                <Input
                  id="operation-type-name"
                  aria-label="Назва"
                  autoFocus
                  {...field}
                  // Several text fields stop the browser's implicit submit, so Enter in the
                  // name submits explicitly; preventDefault keeps it from submitting twice.
                  onPressEnter={(event) => {
                    event.preventDefault();
                    void form.handleSubmit(submit)();
                  }}
                />
              )}
            </Field>
          </FormSection>
          <FormSection
            title="Механізм"
            description="Визначає, як операція змінить облік. Обирається один раз — після створення не змінюється."
          >
            <Field name="primitive" id="operation-type-primitive" spacing="none">
              {(field) => (
                <Radio.Group
                  id="operation-type-primitive"
                  aria-label="Механізм"
                  value={field.value}
                  onChange={(event) => field.onChange(event.target.value)}
                  disabled={fixedPrimitive !== undefined}
                  style={{ display: 'block' }}
                >
                  <Flex vertical gap={12}>
                    {primitiveGroups.map((group) => (
                      <Flex
                        vertical
                        gap={8}
                        key={group.label}
                        role="group"
                        aria-label={group.label}
                      >
                        <Typography.Text type="secondary" strong>
                          {group.label}
                        </Typography.Text>
                        <div className={styles.tiles}>
                          {group.primitives.map((primitive) => (
                            <Radio
                              key={primitive}
                              value={primitive}
                              className={
                                field.value === primitive
                                  ? `${styles.tile} ${styles.selected}`
                                  : styles.tile
                              }
                            >
                              <Flex vertical gap={2}>
                                <Typography.Text strong>
                                  {primitiveLabel(primitive)}
                                </Typography.Text>
                                <Typography.Text type="secondary">
                                  {primitiveHint(primitive)}
                                </Typography.Text>
                              </Flex>
                            </Radio>
                          ))}
                        </div>
                      </Flex>
                    ))}
                  </Flex>
                </Radio.Group>
              )}
            </Field>
          </FormSection>
          <FormSection
            title="Документи-підстави"
            description="Необовʼязково. Можна налаштувати й пізніше на картці типу."
          >
            <Field name="basisDocuments" id="operation-type-basis-documents" spacing="none">
              {(field) => (
                <BasisDocumentRulesEditor
                  value={field.value}
                  onChange={field.onChange}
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
                />
              )}
            </Field>
            {form.formState.errors.basisDocumentGroups ? (
              <Typography.Paragraph type="danger">
                Перевірте назви переліків і виберіть від двох типів у кожному
              </Typography.Paragraph>
            ) : null}
          </FormSection>
        </Form>
      </FormProvider>
    </Modal>
  );
}
