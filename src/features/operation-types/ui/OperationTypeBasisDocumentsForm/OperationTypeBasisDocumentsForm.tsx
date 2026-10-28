import { Card, Flex, Form, Typography } from 'antd';
import { useFormContext, useWatch } from 'react-hook-form';
import { formFieldFor } from '../../../../renderer/lib/components';
import type { OperationTypeBasisDocumentsValues } from '../../model/operation-type-create-schema';
import { BasisDocumentRulesEditor } from '../BasisDocumentRulesEditor';

const Field = formFieldFor<OperationTypeBasisDocumentsValues>();

/**
 * The «Документи-підстави» card of the operation type card, reading the basis form from the
 * surrounding `FormProvider`. Renders no buttons: the page header saves and discards; Enter in a
 * field calls `onSubmit`. `readOnly` shows an inactive type's list without editing.
 */
export function OperationTypeBasisSection({
  readOnly,
  onSubmit,
}: {
  readonly readOnly: boolean;
  readonly onSubmit: () => void;
}) {
  const form = useFormContext<OperationTypeBasisDocumentsValues>();
  const groups = useWatch({ control: form.control, name: 'basisDocumentGroups' });
  return (
    <Card title="Документи-підстави">
      <Form layout="vertical" onFinish={onSubmit}>
        <Flex vertical gap={8}>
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
                disabled={readOnly}
              />
            )}
          </Field>
          {form.formState.errors.basisDocumentGroups ? (
            <Typography.Text type="danger">
              Перевірте назви переліків і виберіть від двох типів у кожному
            </Typography.Text>
          ) : null}
        </Flex>
      </Form>
    </Card>
  );
}
