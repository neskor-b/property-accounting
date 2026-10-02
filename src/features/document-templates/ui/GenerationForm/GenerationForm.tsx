import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form } from 'antd';
import { useForm, useWatch } from 'react-hook-form';
import type { TemplateFieldCaseDto, TemplateFieldKindDto, TemplateFieldRoleDto, TemplateFormDto, TemplateRoleDto } from '../../../../shared/contracts';
import type { GenerationValuesRequest } from '../../../../shared/schemas';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useGenerateDocumentMutation } from '../../api/document-template-api';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt } from '../../model/template-field-kinds';
import { fieldRoleIdAt, rolesInScope } from '../../model/template-roles';
import { generationCompleteness } from '../../model/generation-completeness';
import {
  buildGenerationSchema,
  initialGenerationFormValues,
  toGenerationValues,
  type GenerationFormSubmitValues,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import { GenerationFieldsCard } from './GenerationFieldsCard';
import { RolesCard } from './RolesCard';
import { useRolePick } from './useRolePick';
import { useGenerationInflection, type FieldInflection, type RoleSubject } from './useGenerationInflection';
import { GenerationListTable } from './GenerationListTable';
import { GenerationSummary } from './GenerationSummary';
import styles from './GenerationForm.module.css';

type Props = {
  readonly form: TemplateFormDto;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly fieldCases: readonly TemplateFieldCaseDto[];
  readonly roles: readonly TemplateRoleDto[];
  readonly fieldRoles: readonly TemplateFieldRoleDto[];
  readonly templateId: string;
  readonly templateName: string;
  readonly initialValues?: GenerationValuesRequest;
  readonly documentId: string | null;
  readonly onGenerated: (result: { readonly id: string; readonly fileName: string }) => void;
};

export function GenerationForm({
  form,
  fieldKinds,
  fieldCases,
  roles,
  fieldRoles,
  templateId,
  templateName,
  initialValues,
  documentId,
  onGenerated,
}: Props) {
  const { notification } = AntdApp.useApp();
  const generate = useGenerateDocumentMutation();
  const schema = buildGenerationSchema(form);
  const { control, handleSubmit, formState, setError, setValue, getValues } = useForm<
    GenerationFormValues,
    unknown,
    GenerationFormSubmitValues
  >({
    resolver: zodResolver(schema),
    // defaultValues, not values: re-fetching the template after a kind change must not reset typed input.
    defaultValues: initialGenerationFormValues(form, templateName, initialValues),
  });
  const inflection = useGenerationInflection({ getValues, setValue });
  const pickRole = useRolePick({ getValues, setValue, fillRole: inflection.fillRole });
  const completeness = generationCompleteness(form, useWatch({ control }));
  const rolesOutsideLists = rolesInScope(roles, null);

  // The path of a cell; the field knows how it is inflected, the form knows where it lives.
  const fieldCell = (index: number, field: FieldInflection) => ({ ...field, path: `fields.${index}` as const });
  const listCell = (listIndex: number, rowIndex: number, columnIndex: number, column: FieldInflection) =>
    ({ ...column, path: `lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}` as const });

  // The cells of the fields outside lists that belong to one role.
  function roleFieldCells(roleId: string) {
    return form.fields.flatMap((name, index) => {
      const address = { list: null, name };
      if (fieldRoleIdAt(fieldRoles, address) !== roleId) return [];
      return [fieldCell(index, {
        kind: fieldKindAt(fieldKinds, address),
        attributeId: fieldAttributeIdAt(fieldKinds, address),
        grammaticalCase: fieldCaseAt(fieldCases, address),
      })];
    });
  }

  function pickFieldsRole(input: { readonly role: TemplateRoleDto; readonly subject: RoleSubject; readonly subjectId: string }): void {
    void pickRole({ ...input, cells: roleFieldCells(input.role.id), picksPath: `rolePicks.${input.role.id}` });
  }

  function pickRowRole(listIndex: number, input: { readonly rowIndex: number; readonly role: TemplateRoleDto; readonly subject: RoleSubject; readonly subjectId: string }): void {
    const { name, columns } = form.lists[listIndex];
    const cells = columns.flatMap((column, columnIndex) => {
      const address = { list: name, name: column };
      if (fieldRoleIdAt(fieldRoles, address) !== input.role.id) return [];
      return [listCell(listIndex, input.rowIndex, columnIndex, {
        kind: fieldKindAt(fieldKinds, address),
        attributeId: fieldAttributeIdAt(fieldKinds, address),
        grammaticalCase: fieldCaseAt(fieldCases, address),
      })];
    });
    void pickRole({
      role: input.role, subject: input.subject, subjectId: input.subjectId, cells,
      picksPath: `lists.${listIndex}.rows.${input.rowIndex}.rolePicks.${input.role.id}`,
    });
  }

  function applyColumnCase(listIndex: number, columnIndex: number, column: FieldInflection): Promise<void> {
    const rowCount = getValues(`lists.${listIndex}.rows`).length;
    return inflection.applyCase(Array.from({ length: rowCount }, (_, rowIndex) => listCell(listIndex, rowIndex, columnIndex, column)));
  }

  async function submit(values: GenerationFormSubmitValues): Promise<void> {
    try {
      const result = await generate.mutateAsync({
        templateId,
        title: values.title,
        values: toGenerationValues(form, values),
        documentId,
      });
      onGenerated(result);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося сформувати документ');
      if (failure?.code === 'GENERATED_DOCUMENT_TITLE_INVALID') {
        setError('title', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else {
        notification.error(failureNotification(error, 'Не вдалося сформувати документ'));
      }
    }
  }

  return (
    <Form layout="vertical" onFinish={handleSubmit(submit)} className={styles.root}>
      <div className={styles.layout}>
        <div className={styles.main}>
          {rolesOutsideLists.length > 0 ? (
            <RolesCard control={control} roles={rolesOutsideLists} fieldRoles={fieldRoles} fieldKinds={fieldKinds} fieldCases={fieldCases} onPick={pickFieldsRole} />
          ) : null}
          {form.fields.length > 0 ? (
            <GenerationFieldsCard control={control} fields={form.fields} fieldKinds={fieldKinds} fieldCases={fieldCases} roles={roles} fieldRoles={fieldRoles}
              onApplyCase={(index, field) => inflection.applyCase([fieldCell(index, field)])}
            />
          ) : null}
          {form.lists.map((list, index) => (
            <GenerationListTable
              key={index}
              control={control}
              listIndex={index}
              name={list.name}
              columns={list.columns}
              fieldKinds={fieldKinds}
              fieldCases={fieldCases}
              roles={rolesInScope(roles, list.name)}
              fieldRoles={fieldRoles}
              onPickRole={(pick) => pickRowRole(index, pick)}
              onApplyCase={(columnIndex, column) => applyColumnCase(index, columnIndex, column)}
            />
          ))}
        </div>
        <aside className={styles.aside} aria-label="Документ">
          <GenerationSummary
            control={control}
            titleError={formState.errors.title}
            completeness={completeness}
            isGenerating={generate.isPending}
          />
        </aside>
      </div>
    </Form>
  );
}
