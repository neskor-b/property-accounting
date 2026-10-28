import { useState } from 'react';
import {
  Button,
  Checkbox,
  Flex,
  Form,
  Input,
  Modal,
  Segmented,
  Select,
  Typography,
  Tag,
  App,
} from 'antd';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { formFieldFor } from '../../../../renderer/lib/components';
import { DocumentTypeQuickCreate } from '../../../document-types';
import type {
  BasisDocumentGroupRule,
  BasisDocumentRule,
} from '../../../../shared/operation-types/contract';

export type BasisRequirementDraft =
  | { readonly kind: 'single'; readonly rule: BasisDocumentRule }
  | { readonly kind: 'group'; readonly group: BasisDocumentGroupRule };

const draftSchema = z
  .object({
    kind: z.enum(['single', 'group']),
    name: z.string().trim().max(200, 'Не більше 200 символів'),
    documentTypeId: z.string(),
    required: z.boolean(),
    documentTypeIds: z.array(z.string()),
  })
  .superRefine((draft, context) => {
    if (draft.kind === 'single' && !draft.documentTypeId)
      context.addIssue({
        code: 'custom',
        path: ['documentTypeId'],
        message: 'Оберіть тип документа',
      });
    if (draft.kind === 'group') {
      if (!draft.name)
        context.addIssue({ code: 'custom', path: ['name'], message: 'Вкажіть назву поля' });
      if (draft.documentTypeIds.length < 2)
        context.addIssue({
          code: 'custom',
          path: ['documentTypeIds'],
          message: 'Оберіть щонайменше два типи документа',
        });
    }
  });
type DraftValues = z.infer<typeof draftSchema>;
const Field = formFieldFor<DraftValues>();

/** Isolated RHF draft; cancel discards it, save replaces one requirement in its parent's form. */
export function BasisRequirementDialog({
  target,
  candidates,
  capacity,
  onSave,
  onClose,
}: {
  readonly target: BasisRequirementDraft;
  readonly candidates: readonly { id: string; name: string; isActive: boolean }[];
  readonly capacity: number;
  readonly onSave: (draft: BasisRequirementDraft) => void;
  readonly onClose: () => void;
}) {
  const { notification } = App.useApp();
  const [query, setQuery] = useState('');
  const form = useForm<DraftValues>({
    resolver: zodResolver(draftSchema),
    defaultValues: {
      kind: target.kind,
      name: target.kind === 'group' ? target.group.name : '',
      documentTypeId: target.kind === 'single' ? target.rule.documentTypeId : '',
      required: target.kind === 'single' ? target.rule.required : true,
      documentTypeIds: target.kind === 'group' ? [...target.group.documentTypeIds] : [],
    },
  });
  function submit(values: DraftValues): void {
    if (target.kind === 'single')
      onSave({
        kind: 'single',
        rule: { documentTypeId: values.documentTypeId, required: values.required },
      });
    else
      onSave({
        kind: 'group',
        group: { id: target.group.id, name: values.name, documentTypeIds: values.documentTypeIds },
      });
  }
  return (
    <Modal
      open
      title={target.kind === 'group' ? 'Один із переліку' : 'Конкретний тип документа'}
      onCancel={onClose}
      footer={null}
      afterOpenChange={(open) => {
        if (open) form.setFocus(target.kind === 'single' ? 'documentTypeId' : 'name');
      }}
    >
      <FormProvider {...form}>
        <Form layout="vertical" onFinish={() => void form.handleSubmit(submit)()}>
          {target.kind === 'single' ? (
            <>
              <Field name="documentTypeId" id="basis-rule-type" label="Тип документа" required>
                {(field) => (
                  <Select
                    {...field}
                    id="basis-rule-type"
                    aria-label="Тип документа"
                    placeholder="Оберіть тип документа"
                    showSearch={{ optionFilterProp: 'label' }}
                    options={candidates.map((type) => ({ value: type.id, label: type.name }))}
                  />
                )}
              </Field>
              {target.rule.documentTypeId === '' ? (
                <DocumentTypeQuickCreate
                  onCreated={(created) => {
                    if (!created.causesMovement) {
                      notification.warning({
                        message: 'Тип документа створено, але він не може бути підставою операції',
                      });
                      return;
                    }
                    form.setValue('documentTypeId', created.id, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                />
              ) : null}
              <Field name="required" id="basis-rule-required" label="Обовʼязковість">
                {(field) => (
                  <Segmented
                    id="basis-rule-required"
                    aria-label="Обовʼязковість"
                    options={[
                      { value: 'required', label: 'Обовʼязкова' },
                      { value: 'optional', label: 'За бажанням' },
                    ]}
                    value={field.value ? 'required' : 'optional'}
                    onChange={(value) => field.onChange(value === 'required')}
                  />
                )}
              </Field>
            </>
          ) : (
            <>
              <Field name="name" id="basis-group-name" label="Назва поля" required>
                {(field) => <Input {...field} id="basis-group-name" maxLength={200} />}
              </Field>
              <Input.Search
                aria-label="Пошук типів документів"
                placeholder="Пошук типів документів"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <Field
                name="documentTypeIds"
                id="basis-group-types"
                label="Допустимі типи документів"
                required
              >
                {(field) => (
                  <Flex vertical gap={8}>
                    <Flex wrap gap={4}>
                      {field.value.map((id) => (
                        <Tag key={id}>
                          {candidates.find((type) => type.id === id)?.name ?? 'Тип документа'}
                        </Tag>
                      ))}
                    </Flex>
                    {candidates
                      .filter((type) =>
                        type.name
                          .toLocaleLowerCase('uk-UA')
                          .includes(query.toLocaleLowerCase('uk-UA')),
                      )
                      .map((type) => (
                        <Checkbox
                          key={type.id}
                          checked={field.value.includes(type.id)}
                          disabled={
                            !field.value.includes(type.id) && field.value.length >= capacity
                          }
                          onChange={(event) =>
                            field.onChange(
                              event.target.checked
                                ? [...field.value, type.id]
                                : field.value.filter((id) => id !== type.id),
                            )
                          }
                        >
                          {type.name}
                          {type.isActive ? '' : ' · Неактивний'}
                        </Checkbox>
                      ))}
                  </Flex>
                )}
              </Field>
              <Typography.Paragraph type="secondary">
                Потрібен один документ будь-якого з вибраних типів
              </Typography.Paragraph>
            </>
          )}
          <Flex justify="end" gap={8}>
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
