import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  App as AntdApp,
  Button,
  Collapse,
  Drawer,
  Flex,
  Form,
  Radio,
  Select,
  Typography,
} from 'antd';
import {
  BookOutlined,
  CalendarOutlined,
  DatabaseOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  FontSizeOutlined,
  PlusOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useId, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import type {
  DocumentTemplateDetailsDto,
  TemplateFieldKind,
} from '../../../../shared/document-templates/contract';
import { failureNotification } from '../../../../renderer/lib/invoke-accounting-api';
import { parseInventoryShareChoiceKey, useInventorySummariesQuery } from '../../../inventory';
import { PreviewSubjects } from './PreviewSubjects';
import { usePersonAttributesQuery, useResponsiblePeopleQuery } from '../../../responsible-people';
import {
  useInflectionPreviewQuery,
  useTemplateFieldCaseMutation,
  useTemplateFieldKindMutation,
  useTemplateServiceValuesQuery,
} from '../../api/document-template-api';
import {
  fieldAttributeIdAt,
  fieldCaseAt,
  fieldKindAt,
  grammaticalCaseLabels,
  grammaticalCases,
  inventoryValue,
  isInventoryKind,
  isShareServiceKind,
  type TemplateFieldAddressDto,
} from '../../model/template-field-kinds';
import { fieldRoleIdAt, rolesInScope } from '../../model/template-roles';
import {
  fieldTypeOf,
  fieldTypeOptions,
  inventorySubstituteKinds,
  inventorySubstituteLabels,
  kindOfFieldType,
  personPreview,
  personSubstituteKey,
  personSubstituteSetting,
  type FieldTypeChoice,
} from '../../model/template-setup';
import { RoleCreateModal } from './RoleCreateModal';
import { RolesBar } from './RolesBar';
import styles from './FieldSetupEditor.module.css';

const sourceIcons: Record<FieldTypeChoice, ReactNode> = {
  TEXT: <FontSizeOutlined aria-hidden="true" />,
  DATE: <CalendarOutlined aria-hidden="true" />,
  PERSON: <UserOutlined aria-hidden="true" />,
  INVENTORY: <DatabaseOutlined aria-hidden="true" />,
  LOCATION: <EnvironmentOutlined aria-hidden="true" />,
  ACCOUNTING_BOOK: <BookOutlined aria-hidden="true" />,
  DOCUMENT_REGISTER: <FileTextOutlined aria-hidden="true" />,
};

const schema = z
  .object({
    source: z.enum([
      'TEXT',
      'DATE',
      'PERSON',
      'INVENTORY',
      'LOCATION',
      'ACCOUNTING_BOOK',
      'DOCUMENT_REGISTER',
    ]),
    roleId: z.string().nullable(),
    personValue: z.string(),
    inventoryKind: z.enum(inventorySubstituteKinds),
    grammaticalCase: z.enum(grammaticalCases),
  })
  .superRefine((values, context) => {
    if (values.source === 'PERSON' && !values.roleId)
      context.addIssue({
        code: 'custom',
        path: ['roleId'],
        message: 'Оберіть учасника або додайте нового',
      });
  });
type Values = z.infer<typeof schema>;

/** Edits one template field in a drawer; applying saves it, while closing a dirty draft asks before discarding it. */
export function FieldSetupEditor({
  templateId,
  address,
  details,
  onClose,
  onSaved,
}: {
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
  // The example's card, or its share for the service start and term; each kind keeps its own pick.
  const [cardId, setCardId] = useState('');
  const [shareKey, setShareKey] = useState('');
  const alphabetical = [...(people.data ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, 'uk-UA'),
  );
  const previewPerson =
    alphabetical.find((person) => person.id === personId) ?? alphabetical[0] ?? null;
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
      inventoryKind:
        isInventoryKind(kind) || kind === 'OPERATION_QUANTITY' ? kind : 'INVENTORY_NAME',
      grammaticalCase: fieldCaseAt(details.fieldCases, address),
    },
  });
  const [source, roleId, personValue, inventoryKind, grammaticalCase] = useWatch({
    control,
    name: ['source', 'roleId', 'personValue', 'inventoryKind', 'grammaticalCase'],
  });
  const values = { source, roleId, personValue, inventoryKind, grammaticalCase };
  const previewSelection = isShareServiceKind(values.inventoryKind) ? 'SHARE' : 'CARD';
  const previewChoice =
    previewSelection === 'SHARE' ? parseInventoryShareChoiceKey(shareKey) : null;
  const previewCardId =
    previewChoice?.inventoryItemId ?? (previewSelection === 'CARD' ? cardId : '');
  const summaries = useInventorySummariesQuery(previewCardId === '' ? [] : [previewCardId]);
  const previewItem = summaries.data?.find((item) => item.id === previewCardId) ?? null;
  const previewService = useTemplateServiceValuesQuery(
    previewChoice === null ? [] : [previewChoice.servedSince],
  ).data?.values[0];
  const isDirty = formState.isDirty;
  const roles = rolesInScope(details.roles, address.list);
  const selectedRole = roles.find((role) => role.id === values.roleId);
  const personSetting = personSubstituteSetting(values.personValue);
  const preview =
    values.source === 'PERSON' && previewPerson
      ? personPreview({
          person: previewPerson,
          ...personSetting,
          grammaticalCase: values.grammaticalCase,
        })
      : null;
  const inflected = useInflectionPreviewQuery(preview?.request ? [preview.request] : []);
  const example =
    values.source === 'INVENTORY' && previewItem && values.inventoryKind !== 'OPERATION_QUANTITY'
      ? inventoryValue({ item: previewItem, service: previewService ?? null }, values.inventoryKind)
      : preview?.request
        ? inflected.data?.[0]?.text
        : preview?.nominative;

  function close(): void {
    if (formState.isSubmitting) return;
    if (!isDirty) {
      onClose();
      return;
    }
    modal.confirm({
      title: 'Закрити без застосування змін?',
      content: 'Незастосовані налаштування цього поля буде втрачено.',
      okText: 'Закрити',
      cancelText: 'Продовжити редагування',
      onOk: onClose,
    });
  }

  async function save(next: Values): Promise<void> {
    if (next.source === 'PERSON' && !roles.some((role) => role.id === next.roleId)) {
      setError('roleId', { message: 'Оберіть учасника або додайте нового' });
      return;
    }
    const person = personSubstituteSetting(next.personValue);
    const nextKind: TemplateFieldKind =
      next.source === 'PERSON'
        ? person.kind
        : next.source === 'INVENTORY'
          ? next.inventoryKind
          : kindOfFieldType(next.source);
    setSaveError(false);
    try {
      await setKind.mutateAsync({
        ...address,
        kind: nextKind,
        attributeId: next.source === 'PERSON' ? person.attributeId : null,
        role: next.source === 'PERSON' && next.roleId ? { roleId: next.roleId } : null,
      });
      if (next.source === 'PERSON')
        await setCase.mutateAsync({ ...address, grammaticalCase: next.grammaticalCase });
      onSaved();
    } catch (error) {
      setSaveError(true);
      notification.error(
        failureNotification(error, 'Не вдалося застосувати всі налаштування поля'),
      );
    }
  }

  return (
    <Drawer
      open
      size={560}
      onClose={close}
      closable={!formState.isSubmitting}
      title={
        <div className={styles.heading}>
          <Typography.Text type="secondary" className={styles.eyebrow}>
            Налаштування поля
          </Typography.Text>
          <span className={styles.fieldName}>{address.name}</span>
          <Typography.Text type="secondary" className={styles.scope}>
            {address.list === null ? 'Основні поля документа' : `Список «${address.list}»`}
          </Typography.Text>
        </div>
      }
      footer={
        <Flex justify="flex-end" gap="small" className={styles.footer}>
          <Button onClick={close} disabled={formState.isSubmitting}>
            Скасувати
          </Button>
          <Button
            type="primary"
            loading={formState.isSubmitting}
            onClick={() => void handleSubmit(save)()}
          >
            Застосувати
          </Button>
        </Flex>
      }
    >
      <Form
        layout="vertical"
        className={styles.form}
        onFinish={handleSubmit(save)}
        disabled={formState.isSubmitting}
      >
        <Form.Item label="Звідки брати значення?" htmlFor={`${id}-source`}>
          <Controller
            name="source"
            control={control}
            render={({ field }) => (
              <Radio.Group
                {...field}
                id={`${id}-source`}
                aria-label="Звідки брати значення?"
                className={styles.sourceGrid}
              >
                {fieldTypeOptions.flatMap((group) =>
                  group.options.map((option) => (
                    <Radio
                      key={option.value}
                      value={option.value}
                      className={`${styles.sourceTile} ${field.value === option.value ? styles.selectedSource : ''}`}
                    >
                      <span className={styles.sourceLabel}>
                        {sourceIcons[option.value]}
                        <span>{option.value === 'TEXT' ? 'Ввести вручну' : option.label}</span>
                      </span>
                    </Radio>
                  )),
                )}
              </Radio.Group>
            )}
          />
        </Form.Item>
        {values.source === 'PERSON' ? (
          <div className={styles.settings}>
            <Form.Item
              label="Учасник документа"
              htmlFor={`${id}-role`}
              validateStatus={formState.errors.roleId ? 'error' : undefined}
              help={
                formState.errors.roleId?.message ??
                'Поля одного учасника заповнюються даними однієї людини.'
              }
            >
              <Controller
                name="roleId"
                control={control}
                render={({ field }) => (
                  <Select
                    {...field}
                    value={selectedRole?.id}
                    id={`${id}-role`}
                    placeholder="Оберіть учасника"
                    options={roles.map((role) => ({ value: role.id, label: role.name }))}
                  />
                )}
              />
            </Form.Item>
            <Button
              type="link"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => setCreating(true)}
              className={styles.addParticipant}
            >
              Додати учасника
            </Button>
            {selectedRole ? (
              <>
                <Form.Item label="Дані особи" htmlFor={`${id}-value`}>
                  <Controller
                    name="personValue"
                    control={control}
                    render={({ field }) => (
                      <Select
                        {...field}
                        id={`${id}-value`}
                        loading={attributes.isLoading}
                        options={[
                          { value: 'RESPONSIBLE_PERSON', label: 'ПІБ' },
                          ...(attributes.data ?? [])
                            .filter(
                              (attribute) =>
                                attribute.isActive ||
                                `attribute:${attribute.id}` === values.personValue,
                            )
                            .map((attribute) => ({
                              value: `attribute:${attribute.id}`,
                              label: `${attribute.name}${attribute.isActive ? '' : ' (неактивний)'}`,
                            })),
                        ]}
                      />
                    )}
                  />
                </Form.Item>
                {attributes.isError ? (
                  <Alert type="error" title="Не вдалося завантажити реквізити осіб" />
                ) : null}
                <Form.Item label="Відмінок" htmlFor={`${id}-case`}>
                  <Controller
                    name="grammaticalCase"
                    control={control}
                    render={({ field }) => (
                      <Select
                        {...field}
                        id={`${id}-case`}
                        options={grammaticalCases.map((value) => ({
                          value,
                          label: grammaticalCaseLabels[value],
                        }))}
                      />
                    )}
                  />
                </Form.Item>
              </>
            ) : null}
          </div>
        ) : null}
        {values.source === 'INVENTORY' ? (
          <Form.Item
            className={styles.settings}
            label="Дані майна"
            htmlFor={`${id}-inventory`}
            help={
              values.inventoryKind === 'OPERATION_QUANTITY'
                ? 'Заповнюється з операції документа. У ручній формі — звичайний текст.'
                : 'Усі поля майна в цьому блоці заповнюються з однієї картки майна.'
            }
          >
            <Controller
              name="inventoryKind"
              control={control}
              render={({ field }) => (
                <Select
                  {...field}
                  id={`${id}-inventory`}
                  options={inventorySubstituteKinds.map((value) => ({
                    value,
                    label: inventorySubstituteLabels[value],
                  }))}
                />
              )}
            />
          </Form.Item>
        ) : null}
        {values.source === 'TEXT' ? (
          <Typography.Paragraph className={styles.explanation} type="secondary">
            Значення вводиться вручну під час створення документа.
          </Typography.Paragraph>
        ) : null}
        {values.source === 'DATE' ? (
          <Typography.Paragraph className={styles.explanation} type="secondary">
            Під час створення документа оберіть дату в календарі.
          </Typography.Paragraph>
        ) : null}
      </Form>
      {(values.source === 'PERSON' && selectedRole) || values.source === 'INVENTORY' ? (
        <Alert
          type={inflected.isError ? 'warning' : 'info'}
          className={styles.example}
          showIcon
          title="Так виглядатиме значення"
          description={
            inflected.isError
              ? 'Не вдалося отримати приклад відмінювання.'
              : inflected.isFetching
                ? 'Оновлення прикладу…'
                : example || 'Оберіть дані в блоці «Перевірити на прикладі» нижче.'
          }
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {values.source === 'PERSON' || values.source === 'INVENTORY' ? (
        <Collapse
          ghost
          className={styles.disclosure}
          items={[
            {
              key: 'preview',
              label: 'Перевірити на прикладі',
              children: (
                <PreviewSubjects
                  source={values.source}
                  person={previewPerson}
                  onPersonChange={(person) => setPersonId(person.id)}
                  inventory={{
                    selection: previewSelection,
                    value: previewSelection === 'SHARE' ? shareKey : cardId,
                    item: previewItem,
                    error: summaries.error,
                    onChange: previewSelection === 'SHARE' ? setShareKey : setCardId,
                  }}
                />
              ),
            },
          ]}
        />
      ) : null}
      {saveError ? (
        <Alert
          type="error"
          title="Не всі зміни застосовано"
          description="Частину налаштувань могло бути збережено. Повторіть застосування, щоб завершити налаштування поля."
          style={{ marginBottom: 16 }}
        />
      ) : null}
      {values.source === 'PERSON' && roles.length > 0 && !formState.isSubmitting ? (
        <Collapse
          ghost
          className={styles.disclosure}
          items={[
            {
              key: 'participants',
              label: 'Керувати учасниками',
              children: (
                <RolesBar
                  templateId={templateId}
                  list={address.list}
                  roles={roles}
                  fieldRoles={details.fieldRoles}
                />
              ),
            },
          ]}
        />
      ) : null}
      {creating ? (
        <RoleCreateModal
          templateId={templateId}
          list={address.list}
          onClose={() => setCreating(false)}
          onCreated={(role) => {
            setValue('roleId', role.id, { shouldDirty: true, shouldValidate: true });
            setCreating(false);
          }}
        />
      ) : null}
    </Drawer>
  );
}
