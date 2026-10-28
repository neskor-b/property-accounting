import { Divider, Flex, Form, Input, Radio, theme, Typography } from 'antd';
import type { ReactNode } from 'react';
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

const Field = formFieldFor<OperationTypeCreateValues>();

type OperationTypeCreateFormProps = {
  /** The `<form>` id; the caller's submit button points at it with `form={formId}`. */
  readonly formId: string;
  /** When set, the mechanism is preselected and cannot be changed. */
  readonly fixedPrimitive?: OperationTypeCreateValues['primitive'];
  /** Saves the type; a rejection keeps the entered values and lands on a field or in a toast. */
  readonly onSubmit: (values: OperationTypeCreateValues) => Promise<void>;
  /**
   * `'page'` (default) puts each section's title beside its fields; `'modal'` puts it above them,
   * so a window gives the fields its whole width.
   */
  readonly layout?: 'page' | 'modal';
};

type SectionProps = {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
};

/** A section of the form inside a window: title and description above the fields. */
function StackedSection({ title, description, children }: SectionProps) {
  return (
    <section>
      <Flex vertical gap={4} style={{ marginBottom: 12 }}>
        <Typography.Title level={5} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {description ? <Typography.Text type="secondary">{description}</Typography.Text> : null}
      </Flex>
      {children}
    </section>
  );
}

/**
 * The fields of a new operation type (§5.1.1): name, mechanism chosen once, and the basis list,
 * in three sections. Renders no surface and no buttons: the create page and the quick-create
 * window supply both and submit through `formId`.
 */
export function OperationTypeCreateForm({
  formId,
  fixedPrimitive,
  onSubmit,
  layout = 'page',
}: OperationTypeCreateFormProps) {
  const Section = layout === 'modal' ? StackedSection : FormSection;
  // In a window the sections stack, so a line between them takes the place of FormSection's own.
  const separator = layout === 'modal' ? <Divider style={{ margin: '16px 0' }} /> : null;
  const form = useForm<OperationTypeCreateValues>({
    resolver: zodResolver(operationTypeCreateSchema),
    defaultValues: {
      name: '',
      primitive: fixedPrimitive ?? 'INCOMING',
      basisDocuments: [],
      basisDocumentGroups: [],
    },
  });
  const { token } = theme.useToken();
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
    <FormProvider {...form}>
      <Form id={formId} layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
        <Section title="Назва">
          <Field name="name" id="operation-type-name">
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
        </Section>
        {separator}
        <Section
          title="Механізм"
          description="Визначає, як операція змінить облік. Обирається один раз — після створення не змінюється."
        >
          <Field name="primitive" id="operation-type-primitive">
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
                    <Flex vertical gap={8} key={group.label} role="group" aria-label={group.label}>
                      <Typography.Text type="secondary" strong>
                        {group.label}
                      </Typography.Text>
                      {/* Tiles wrap by the width of the form's own container, so a modal gets fewer per row. */}
                      <Flex wrap gap={8}>
                        {group.primitives.map((primitive) => {
                          const isSelected = field.value === primitive;
                          return (
                            <Radio
                              key={primitive}
                              value={primitive}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                flex: '1 1 200px',
                                maxWidth: '100%',
                                margin: 0,
                                padding: token.paddingSM,
                                borderRadius: token.borderRadius,
                                border: `1px solid ${isSelected ? token.colorPrimary : token.colorBorderSecondary}`,
                                background: isSelected
                                  ? token.colorPrimaryBg
                                  : token.colorBgContainer,
                              }}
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
                          );
                        })}
                      </Flex>
                    </Flex>
                  ))}
                </Flex>
              </Radio.Group>
            )}
          </Field>
        </Section>
        {separator}
        <Section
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
        </Section>
      </Form>
    </FormProvider>
  );
}
