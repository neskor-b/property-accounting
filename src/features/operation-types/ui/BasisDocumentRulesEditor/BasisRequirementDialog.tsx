import { Alert, Button, Flex, Form, Input, Select, Modal } from 'antd';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { formFieldFor } from '../../../../renderer/lib/components';
import type { BasisDocumentGroupRule } from '../../../../shared/operation-types/contract';

const draftSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву поля').max(200, 'Не більше 200 символів'),
  documentTypeIds: z.array(z.string()).min(2, 'Оберіть щонайменше два типи документа'),
});
type DraftValues = z.infer<typeof draftSchema>;
const Field = formFieldFor<DraftValues>();

/**
 * The «Підстава: один із переліку» window for one alternative requirement. Holds an isolated
 * draft: «Скасувати» discards it, «Застосувати» hands the group to `onSave`, which replaces it in
 * the parent's form. `capacity` caps how many types the group may hold.
 */
export function BasisRequirementDialog({
  group,
  candidates,
  capacity,
  onSave,
  onClose,
}: {
  readonly group: BasisDocumentGroupRule;
  readonly candidates: readonly { id: string; name: string; isActive: boolean }[];
  readonly capacity: number;
  readonly onSave: (group: BasisDocumentGroupRule) => void;
  readonly onClose: () => void;
}) {
  const form = useForm<DraftValues>({
    resolver: zodResolver(draftSchema),
    defaultValues: { name: group.name, documentTypeIds: [...group.documentTypeIds] },
  });
  function submit(values: DraftValues): void {
    onSave({ id: group.id, name: values.name, documentTypeIds: values.documentTypeIds });
  }
  return (
    <Modal
      open
      title="Підстава: один із переліку"
      onCancel={onClose}
      footer={null}
      afterOpenChange={(open) => {
        if (open) form.setFocus('name');
      }}
    >
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          <Field name="name" id="basis-group-name" label="Назва поля в майстрі" required>
            {(field) => <Input {...field} id="basis-group-name" maxLength={200} />}
          </Field>
          <Field
            name="documentTypeIds"
            id="basis-group-types"
            label="Допустимі типи документів (щонайменше два)"
            required
          >
            {(field) => (
              <Select<string[]>
                id="basis-group-types"
                mode="multiple"
                placeholder="Оберіть типи документів"
                showSearch={{ optionFilterProp: 'label' }}
                maxCount={capacity}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                notFoundContent="Немає типів, які можна додати"
                options={candidates.map((type) => ({
                  value: type.id,
                  label: type.isActive ? type.name : `${type.name} · Неактивний`,
                }))}
              />
            )}
          </Field>
          <Alert
            type="info"
            showIcon
            title="Під час внесення операції потрібно вибрати один документ будь-якого з цих типів. Така підстава завжди обовʼязкова."
          />
          <Flex justify="end" gap={8} style={{ marginTop: 24 }}>
            <Button onClick={onClose}>Скасувати</Button>
            <Button type="primary" htmlType="submit">
              Застосувати
            </Button>
          </Flex>
        </Form>
      </FormProvider>
    </Modal>
  );
}
