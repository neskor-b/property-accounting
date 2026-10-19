import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form } from 'antd';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { FormProvider, useForm, useFormContext, useFormState } from 'react-hook-form';
import type {
  GenerationValuesRequest,
  TemplateAutofillDto,
  TemplateFieldCaseDto,
  TemplateFieldKindDto,
  TemplateFieldRoleDto,
  TemplateFormDto,
  TemplateRoleDto,
} from '../../../../shared/document-templates/contract';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useGenerateDocumentMutation,
  useTemplateAutofillQuery,
} from '../../api/document-template-api';
import { fieldAttributeIdAt, fieldCaseAt, fieldKindAt } from '../../model/template-field-kinds';
import { fillSlotKeyOf, fillSlots, type FillSlot } from '../../model/template-roles';
import { toGenerationSource, type TemplateSettings } from '../../model/operation-autofill';
import {
  buildGenerationSchema,
  initialGenerationFormValues,
  toGenerationValues,
  type GenerationFormSubmitValues,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import { AutofillAttentionCard } from './AutofillAttentionCard';
import { AutofillSourceBar, type SourceRejection } from './AutofillSourceBar';
import { GenerationFieldsCard } from './GenerationFieldsCard';
import { RolesCard } from './RolesCard';
import { useRolePick } from './useRolePick';
import {
  useGenerationInflection,
  type FieldInflection,
  type RoleSubject,
} from './useGenerationInflection';
import { useOperationAutofill } from './useOperationAutofill';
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

/**
 * The form that generates a document from a template. It owns the form state and puts it under a
 * `FormProvider`; with a `documentId` the form is filled from that document's operations
 * (specification §8.8), without one it is filled by hand only.
 */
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
  const methods = useForm<GenerationFormValues, unknown, GenerationFormSubmitValues>({
    resolver: zodResolver(buildGenerationSchema(form)),
    // defaultValues, not values: re-fetching the template after a kind change must not reset typed input.
    defaultValues: initialGenerationFormValues(form, templateName, initialValues),
  });

  return (
    <FormProvider {...methods}>
      <GenerationFormContent
        form={form}
        settings={{ fieldKinds, fieldCases, roles, fieldRoles }}
        templateId={templateId}
        documentId={documentId}
        onGenerated={onGenerated}
      />
    </FormProvider>
  );
}

type ContentProps = {
  readonly form: TemplateFormDto;
  readonly settings: TemplateSettings;
  readonly templateId: string;
  readonly documentId: string | null;
  readonly onGenerated: Props['onGenerated'];
};

// Everything that needs the form's context: the single inflection, the autofill from the
// document's operations, and the submit. Mounted once per form.
function GenerationFormContent({
  form,
  settings,
  templateId,
  documentId,
  onGenerated,
}: ContentProps) {
  const { roles, fieldRoles, fieldKinds, fieldCases } = settings;
  const { notification } = AntdApp.useApp();
  const generate = useGenerateDocumentMutation();
  const { control, handleSubmit, setError, setValue, getValues } = useFormContext<
    GenerationFormValues,
    unknown,
    GenerationFormSubmitValues
  >();
  const { isDirty } = useFormState({ control });
  const inflection = useGenerationInflection({ getValues, setValue });
  const pickRole = useRolePick({ getValues, setValue, fillRole: inflection.fillRole });
  const source = useTemplateAutofillQuery({ templateId, documentId });
  const autofill = useOperationAutofill({ form, settings, autofill: source.data, inflection });
  const [rejection, setRejection] = useState<SourceRejection | null>(null);
  // The default source is considered once, on the first answer: a refetch, a retry after the
  // user started typing, or a return from the manual mode never applies it by itself.
  const defaultConsidered = useRef(false);
  const slotsOutsideLists = fillSlots({
    roles,
    fieldRoles,
    fieldKinds,
    list: null,
    fields: form.fields,
  });

  // The operations arrive after the form is shown, and filling them in asks main for inflections.
  const applyDefaultSource = useEffectEvent((answer: TemplateAutofillDto) => {
    if (defaultConsidered.current) return;
    defaultConsidered.current = true;
    const first = answer.operations[0];
    if (first === undefined || isDirty || autofill.application.status !== 'undecided') return;
    void autofill.selectOperation(first.id);
  });
  useEffect(() => {
    if (source.data !== undefined) applyDefaultSource(source.data);
  }, [source.data]);

  // The path of a cell; the field knows how it is inflected, the form knows where it lives.
  const fieldCell = (index: number, field: FieldInflection) => ({
    ...field,
    path: `fields.${index}` as const,
  });
  const listCell = (
    listIndex: number,
    rowIndex: number,
    columnIndex: number,
    column: FieldInflection,
  ) => ({ ...column, path: `lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}` as const });

  // The cells of the fields outside lists that one slot fills.
  function slotFieldCells(slotKey: string) {
    return form.fields.flatMap((name, index) => {
      const address = { list: null, name };
      if (fillSlotKeyOf({ fieldRoles, fieldKinds, list: null, name }) !== slotKey) return [];
      return [
        fieldCell(index, {
          kind: fieldKindAt(fieldKinds, address),
          attributeId: fieldAttributeIdAt(fieldKinds, address),
          grammaticalCase: fieldCaseAt(fieldCases, address),
        }),
      ];
    });
  }

  function pickFieldsSlot(input: {
    readonly slot: FillSlot;
    readonly subject: RoleSubject;
    readonly subjectId: string;
  }): void {
    void pickRole({
      ...input,
      cells: slotFieldCells(input.slot.key),
      picksPath: `rolePicks.${input.slot.key}`,
    });
  }

  function pickRowSlot(
    listIndex: number,
    input: {
      readonly rowIndex: number;
      readonly slot: FillSlot;
      readonly subject: RoleSubject;
      readonly subjectId: string;
    },
  ): void {
    const { name, columns } = form.lists[listIndex];
    const cells = columns.flatMap((column, columnIndex) => {
      const address = { list: name, name: column };
      if (fillSlotKeyOf({ fieldRoles, fieldKinds, list: name, name: column }) !== input.slot.key)
        return [];
      return [
        listCell(listIndex, input.rowIndex, columnIndex, {
          kind: fieldKindAt(fieldKinds, address),
          attributeId: fieldAttributeIdAt(fieldKinds, address),
          grammaticalCase: fieldCaseAt(fieldCases, address),
        }),
      ];
    });
    void pickRole({
      slot: input.slot,
      subject: input.subject,
      subjectId: input.subjectId,
      cells,
      picksPath: `lists.${listIndex}.rows.${input.rowIndex}.rolePicks.${input.slot.key}`,
    });
  }

  function applyColumnCase(
    listIndex: number,
    columnIndex: number,
    column: FieldInflection,
  ): Promise<void> {
    const rowCount = getValues(`lists.${listIndex}.rows`).length;
    return inflection.applyCase(
      Array.from({ length: rowCount }, (_, rowIndex) =>
        listCell(listIndex, rowIndex, columnIndex, column),
      ),
    );
  }

  async function submit(values: GenerationFormSubmitValues): Promise<void> {
    if (autofill.application.status === 'applying') return;
    // A repeated refusal mounts its message anew, so a resubmit never fails without one.
    setRejection(null);
    try {
      const result = await generate.mutateAsync({
        templateId,
        title: values.title,
        values: toGenerationValues(form, values),
        documentId,
        source: toGenerationSource({ form, settings, values }),
      });
      onGenerated(result);
    } catch (error) {
      const failure = publicErrorOf(error, 'Не вдалося сформувати документ');
      const { operationId } = values.autofill;
      if (failure?.code === 'GENERATED_DOCUMENT_TITLE_INVALID') {
        setError('title', { type: 'server', message: failure.message }, { shouldFocus: true });
      } else if (failure?.code === 'GENERATION_SOURCE_INVALID' && operationId !== null) {
        // Shown beside the source, which offers another operation or the manual mode.
        setRejection({ operationId, message: failure.message });
      } else {
        notification.error(failureNotification(error, 'Не вдалося сформувати документ'));
      }
    }
  }

  return (
    <Form layout="vertical" onFinish={handleSubmit(submit)} className={styles.root}>
      <div className={styles.layout}>
        {documentId !== null ? (
          <AutofillSourceBar
            form={form}
            settings={settings}
            source={source}
            autofill={autofill}
            rejection={rejection}
            onRejectionSettled={() => setRejection(null)}
          />
        ) : null}
        <AutofillAttentionCard
          form={form}
          settings={settings}
          autofill={autofill}
          documentDate={source.data?.documentDate ?? null}
        />
        <div className={styles.main}>
          {slotsOutsideLists.length > 0 ? (
            <RolesCard
              slots={slotsOutsideLists}
              fields={form.fields}
              settings={settings}
              onPick={pickFieldsSlot}
            />
          ) : null}
          {form.fields.length > 0 ? (
            <GenerationFieldsCard
              fields={form.fields}
              settings={settings}
              onApplyCase={(index, field) => inflection.applyCase([fieldCell(index, field)])}
            />
          ) : null}
        </div>
        <aside className={styles.aside} aria-label="Документ">
          <GenerationSummary
            form={form}
            busy={
              generate.isPending
                ? 'GENERATING'
                : autofill.application.status === 'applying'
                  ? 'APPLYING'
                  : null
            }
          />
        </aside>
        <div className={styles.lists}>
          {form.lists.map((list, index) => (
            <GenerationListTable
              key={index}
              listIndex={index}
              list={list}
              settings={settings}
              onPickSlot={(pick) => pickRowSlot(index, pick)}
              onApplyCase={(columnIndex, column) => applyColumnCase(index, columnIndex, column)}
            />
          ))}
        </div>
      </div>
    </Form>
  );
}
