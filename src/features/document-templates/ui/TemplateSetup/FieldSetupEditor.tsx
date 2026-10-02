import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, App as AntdApp, Button, Collapse, Drawer, Flex, Form, Select, Typography } from 'antd';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import type { DocumentTemplateDetailsDto } from '../../../../shared/contracts';
import type { TemplateFieldKind } from '../../../../shared/schemas';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { useInventorySummariesQuery } from '../../../inventory';
import { PreviewSubjects } from './PreviewSubjects';
import { usePersonAttributesQuery, useResponsiblePeopleQuery } from '../../../responsible-people';
import { useInflectionPreviewQuery, useTemplateFieldCaseMutation, useTemplateFieldKindMutation } from '../../api/document-template-api';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt, grammaticalCaseLabels, grammaticalCases, inventoryValue, isInventoryKind, type TemplateFieldAddressDto } from '../../model/template-field-kinds';
import { fieldRoleIdAt, rolesInScope } from '../../model/template-roles';
import { fieldTypeOf, fieldTypeOptions, inventorySubstituteKinds, inventorySubstituteLabels, kindOfFieldType, personPreview, personSubstituteKey, personSubstituteSetting } from '../../model/template-setup';
import { RoleCreateModal } from './RoleCreateModal';
import { RolesBar } from './RolesBar';

const schema = z.object({
  source: z.enum(['TEXT', 'DATE', 'PERSON', 'INVENTORY', 'LOCATION', 'ACCOUNTING_BOOK', 'DOCUMENT_REGISTER']),
  roleId: z.string().nullable(),
  personValue: z.string(),
  inventoryKind: z.enum(inventorySubstituteKinds),
  grammaticalCase: z.enum(grammaticalCases),
}).superRefine((values, context) => {
  if (values.source === 'PERSON' && !values.roleId) context.addIssue({ code: 'custom', path: ['roleId'], message: 'Оберіть учасника або додайте нового' });
});
type Values = z.infer<typeof schema>;

export function FieldSetupEditor({ templateId, address, details, onClose, onSaved }: {
  readonly templateId: string;
  readonly address: TemplateFieldAddressDto;
  readonly details: DocumentTemplateDetailsDto;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const id = useId();
  const { notification, modal } = AntdApp.useApp();
  const attributes = usePersonAttributesQuery();
  const people = useResponsiblePeopleQuery({ includeInactive: false });
  const [personId, setPersonId] = useState<string | null>(null);
  const [itemId, setItemId] = useState('');
  const summaries = useInventorySummariesQuery(itemId === '' ? [] : [itemId]);
  const alphabetical = [...(people.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'uk-UA'));
  const previewPerson = alphabetical.find((person) => person.id === personId) ?? alphabetical[0] ?? null;
  const previewItem = summaries.data?.find((item) => item.id === itemId) ?? null;
  const setKind = useTemplateFieldKindMutation(templateId);
  const setCase = useTemplateFieldCaseMutation(templateId);
  const [creating, setCreating] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const kind = fieldKindAt(details.fieldKinds, address);
  const { control, setValue, setError, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      source: fieldTypeOf(kind),
      roleId: fieldRoleIdAt(details.fieldRoles, address),
      personValue: personSubstituteKey(kind, fieldAttributeIdAt(details.fieldKinds, address)),
      inventoryKind: isInventoryKind(kind) ? kind : 'INVENTORY_NAME',
      grammaticalCase: fieldCaseAt(details.fieldCases, address),
    },
  });
  const [source, roleId, personValue, inventoryKind, grammaticalCase] = useWatch({
    control, name: ['source', 'roleId', 'personValue', 'inventoryKind', 'grammaticalCase'],
  });
  const values = { source, roleId, personValue, inventoryKind, grammaticalCase };
  const isDirty = formState.isDirty;
  const roles = rolesInScope(details.roles, address.list);
  const selectedRole = roles.find((role) => role.id === values.roleId);
  const personSetting = personSubstituteSetting(values.personValue);
  const preview = values.source === 'PERSON' && previewPerson ? personPreview({ person: previewPerson, ...personSetting, grammaticalCase: values.grammaticalCase }) : null;
  const inflected = useInflectionPreviewQuery(preview?.request ? [preview.request] : []);
  const example = values.source === 'INVENTORY' && previewItem ? inventoryValue(previewItem, values.inventoryKind)
    : preview?.request ? inflected.data?.[0]?.text : preview?.nominative;

  function close(): void {
    if (formState.isSubmitting) return;
    if (!isDirty) { onClose(); return; }
    modal.confirm({ title: 'Закрити без застосування змін?', content: 'Незастосовані налаштування цього поля буде втрачено.', okText: 'Закрити', cancelText: 'Продовжити редагування', onOk: onClose });
  }

  async function save(next: Values): Promise<void> {
    if (next.source === 'PERSON' && !roles.some((role) => role.id === next.roleId)) {
      setError('roleId', { message: 'Оберіть учасника або додайте нового' });
      return;
    }
    const person = personSubstituteSetting(next.personValue);
    const nextKind: TemplateFieldKind = next.source === 'PERSON' ? person.kind
      : next.source === 'INVENTORY' ? next.inventoryKind : kindOfFieldType(next.source);
    setSaveError(false);
    try {
      await setKind.mutateAsync({ ...address, kind: nextKind, attributeId: next.source === 'PERSON' ? person.attributeId : null,
        role: next.source === 'PERSON' && next.roleId ? { roleId: next.roleId } : null });
      if (next.source === 'PERSON') await setCase.mutateAsync({ ...address, grammaticalCase: next.grammaticalCase });
      onSaved();
    } catch (error) {
      setSaveError(true);
      notification.error(failureNotification(error, 'Не вдалося застосувати всі налаштування поля'));
    }
  }

  return (
    <Drawer open title={`Поле «${address.name}»`} size={480} onClose={close} closable={!formState.isSubmitting}
      footer={<Flex justify="space-between" gap="small"><Button onClick={close} disabled={formState.isSubmitting}>Скасувати</Button><Button type="primary" loading={formState.isSubmitting} onClick={() => void handleSubmit(save)()}>Застосувати</Button></Flex>}>
      <Typography.Paragraph type="secondary">{address.list === null ? 'Основні поля документа' : `Список «${address.list}»`}</Typography.Paragraph>
      <Form layout="vertical" onFinish={handleSubmit(save)} disabled={formState.isSubmitting}>
        <Form.Item label="Звідки брати значення?" htmlFor={`${id}-source`}>
          <Controller name="source" control={control} render={({ field }) => <Select {...field} id={`${id}-source`} options={fieldTypeOptions.map((group) => ({ label: group.label, options: group.options.map((option) => ({ ...option, label: option.value === 'TEXT' ? 'Ввести вручну' : option.label })) }))} />} />
        </Form.Item>
        {values.source === 'PERSON' ? <>
          <Form.Item label="Чиї дані?" htmlFor={`${id}-role`} validateStatus={formState.errors.roleId ? 'error' : undefined} help={formState.errors.roleId?.message ?? 'Поля одного учасника заповнюються даними однієї людини.'}>
            <Controller name="roleId" control={control} render={({ field }) => <Select {...field} value={selectedRole?.id} id={`${id}-role`} placeholder="Оберіть учасника" options={roles.map((role) => ({ value: role.id, label: role.name }))} />} />
          </Form.Item>
          <Button onClick={() => setCreating(true)} style={{ marginBottom: 24 }}>+ Додати учасника</Button>
          {selectedRole ? <>
            <Form.Item label="Які дані?" htmlFor={`${id}-value`}>
              <Controller name="personValue" control={control} render={({ field }) => <Select {...field} id={`${id}-value`} loading={attributes.isLoading} options={[
                { value: 'RESPONSIBLE_PERSON', label: 'ПІБ' },
                ...(attributes.data ?? []).filter((attribute) => attribute.isActive || `attribute:${attribute.id}` === values.personValue).map((attribute) => ({ value: `attribute:${attribute.id}`, label: `${attribute.name}${attribute.isActive ? '' : ' (неактивний)'}` })),
              ]} />} />
            </Form.Item>
            {attributes.isError ? <Alert type="error" title="Не вдалося завантажити реквізити осіб" /> : null}
            <Form.Item label="Форма написання" htmlFor={`${id}-case`}>
              <Controller name="grammaticalCase" control={control} render={({ field }) => <Select {...field} id={`${id}-case`} options={grammaticalCases.map((value) => ({ value, label: grammaticalCaseLabels[value] }))} />} />
            </Form.Item>
          </> : null}
        </> : null}
        {values.source === 'INVENTORY' ? <Form.Item label="Які дані майна?" htmlFor={`${id}-inventory`} help="Усі поля майна в цьому блоці заповнюються з однієї картки майна.">
          <Controller name="inventoryKind" control={control} render={({ field }) => <Select {...field} id={`${id}-inventory`} options={inventorySubstituteKinds.map((value) => ({ value, label: inventorySubstituteLabels[value] }))} />} />
        </Form.Item> : null}
        {values.source === 'TEXT' ? <Typography.Paragraph type="secondary">Значення вводиться вручну під час створення документа.</Typography.Paragraph> : null}
        {values.source === 'DATE' ? <Typography.Paragraph type="secondary">Під час створення документа оберіть дату в календарі.</Typography.Paragraph> : null}
      </Form>
      {(values.source === 'PERSON' && selectedRole) || values.source === 'INVENTORY' ? <Alert type={inflected.isError ? 'warning' : 'info'} title="Приклад значення" description={inflected.isError ? 'Не вдалося отримати приклад відмінювання.' : inflected.isFetching ? 'Оновлення прикладу…' : example || 'Оберіть дані в блоці «Перевірити на прикладі» нижче.'} style={{ marginBottom: 16 }} /> : null}
      {values.source === 'PERSON' || values.source === 'INVENTORY' ? <Collapse style={{ marginBottom: 16 }} items={[{
        key: 'preview', label: 'Перевірити на прикладі', children: <PreviewSubjects
          source={values.source} person={previewPerson} onPersonChange={(person) => setPersonId(person.id)}
          itemId={itemId} item={previewItem} itemError={summaries.error} onItemChange={setItemId} />,
      }]} /> : null}
      {saveError ? <Alert type="error" title="Не всі зміни застосовано" description="Частину налаштувань могло бути збережено. Повторіть застосування, щоб завершити налаштування поля." style={{ marginBottom: 16 }} /> : null}
      {values.source === 'PERSON' && roles.length > 0 && !formState.isSubmitting ? <Collapse items={[{ key: 'participants', label: 'Керувати учасниками', children: <RolesBar templateId={templateId} list={address.list} roles={roles} fieldRoles={details.fieldRoles} /> }]} /> : null}
      {creating ? <RoleCreateModal templateId={templateId} list={address.list} onClose={() => setCreating(false)} onCreated={(role) => { setValue('roleId', role.id, { shouldDirty: true, shouldValidate: true }); setCreating(false); }} /> : null}
    </Drawer>
  );
}
