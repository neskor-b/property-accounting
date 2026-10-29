import { ComputationProvider, ComputationErrors } from './ComputedValue';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, App as AntdApp, Button, Form } from 'antd';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { FormProvider, useForm, useFormContext, useFormState } from 'react-hook-form';
import type {
  DocumentTemplateDetailsDto,
  GenerationValuesRequest,
  TemplateAutofillDto,
  TemplateFormDto,
} from '../../../../shared/document-templates/contract';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import {
  useGenerateDocumentMutation,
  useTemplateAutofillQuery,
} from '../../api/document-template-api';
import { fillSlots } from '../../model/template-roles';
import { toGenerationSource, type TemplateSettings } from '../../model/operation-autofill';
import {
  buildGenerationSchema,
  initialGenerationFormValues,
  fieldCellPath,
  toGenerationValues,
  type GenerationFormSubmitValues,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import { AutofillAttentionCard } from './AutofillAttentionCard';
import { AutofillSourceBar, type SourceRejection } from './AutofillSourceBar';
import { GenerationFieldsCard } from './GenerationFieldsCard';
import { RolesCard } from './RolesCard';
import { useRolePick } from './useRolePick';
import { useGenerationInflection } from './useGenerationInflection';
import { useOperationAutofill } from './useOperationAutofill';
import { useServiceTermRefresh } from './useServiceTermRefresh';
import { GenerationListTable } from './GenerationListTable';
import { GenerationSummary } from './GenerationSummary';
import styles from './GenerationForm.module.css';

/** The initial intent of one generation session; repeating never autofills from an operation. */
type GenerationStart =
  | { readonly kind: 'MANUAL' }
  | { readonly kind: 'REPEAT'; readonly values: GenerationValuesRequest }
  | { readonly kind: 'DOCUMENT'; readonly documentId: string };

type Props = {
  readonly template: DocumentTemplateDetailsDto;
  readonly start: GenerationStart;
  readonly onGenerated: (result: { readonly id: string; readonly fileName: string }) => void;
};

/**
 * The form that generates a document from a template. It owns the form state and puts it under a
 * `FormProvider`; a DOCUMENT start fills it from that document's operations
 * (specification §8.8), without one it is filled by hand only.
 */
export function GenerationForm({ template, start, onGenerated }: Props) {
  const { form, fieldKinds, fieldCases, roles, fieldRoles } = template;
  const templateId = template.template.id;
  const initialValues = start.kind === 'REPEAT' ? start.values : undefined;
  const documentId = start.kind === 'DOCUMENT' ? start.documentId : null;
  const methods = useForm<GenerationFormValues, unknown, GenerationFormSubmitValues>({
    resolver: zodResolver(buildGenerationSchema(form)),
    // defaultValues, not values: re-fetching the template after a kind change must not reset typed input.
    defaultValues: initialGenerationFormValues(template, initialValues),
  });

  return (
    <FormProvider {...methods}>
      <ComputationProvider template={template}>
        <GenerationFormContent
          form={form}
          settings={{ fieldKinds, fieldCases, roles, fieldRoles }}
          templateId={templateId}
          documentId={documentId}
          onGenerated={onGenerated}
        />
      </ComputationProvider>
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
  const { roles, fieldRoles, fieldKinds } = settings;
  const { notification } = AntdApp.useApp();
  const generate = useGenerateDocumentMutation();
  const {
    control,
    handleSubmit,
    setError,
    setValue,
    getValues,
    formState: { isReady },
  } = useFormContext<GenerationFormValues, unknown, GenerationFormSubmitValues>();
  const { isDirty } = useFormState({ control });
  const inflection = useGenerationInflection({ getValues, setValue });
  const rolePick = useRolePick({
    getValues,
    setValue,
    form,
    settings,
    fillRole: inflection.fillRole,
    applyCase: inflection.applyCase,
  });
  const source = useTemplateAutofillQuery({ templateId, documentId });
  const autofill = useOperationAutofill({ form, settings, autofill: source.data, inflection });
  const termRefresh = useServiceTermRefresh({
    form,
    settings,
    getValues,
    writeCell: inflection.writeCell,
  });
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
  // A new session waits for the current read: cached operations may predate a document edit.
  // Child writes also wait for RHF subscriptions to be ready.
  useEffect(() => {
    if (isReady && source.isSuccess && !source.isFetching) applyDefaultSource(source.data);
  }, [isReady, source.data, source.isSuccess, source.isFetching]);

  async function submit(values: GenerationFormSubmitValues): Promise<void> {
    if (autofill.application.status === 'applying') return;
    // A repeated refusal mounts its message anew, so a resubmit never fails without one.
    setRejection(null);
    // The terms are counted to the day of the request, which may be later than the pick.
    if (!(await termRefresh.refresh())) return;
    const current = getValues();
    try {
      const result = await generate.mutateAsync({
        templateId,
        title: values.title,
        values: toGenerationValues(form, current),
        documentId,
        source: toGenerationSource({ form, settings, values: current }),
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
      {termRefresh.failed ? (
        <Alert
          type="error"
          showIcon
          title="Не вдалося уточнити строк експлуатації"
          description="Документ не сформовано, введені значення збережено. Спробуйте ще раз."
          action={<Button onClick={() => void handleSubmit(submit)()}>Повторити</Button>}
        />
      ) : null}
      <ComputationErrors />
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
              onPick={(pick) => void rolePick.pickFieldsSlot(pick)}
            />
          ) : null}
          {form.fields.length > 0 ? (
            <GenerationFieldsCard
              fields={form.fields}
              settings={settings}
              onApplyCase={(index, field) =>
                inflection.applyCase([{ ...field, path: fieldCellPath(index) }])
              }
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
              onPickSlot={(pick) => void rolePick.pickRowSlot(index, pick)}
              onBeforeRowsChange={() => inflection.cancelPending(index)}
              onApplyCase={(columnIndex, column) =>
                rolePick.applyColumnCase(index, columnIndex, column)
              }
            />
          ))}
        </div>
      </div>
    </Form>
  );
}
