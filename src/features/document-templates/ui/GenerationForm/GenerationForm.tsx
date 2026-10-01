import { zodResolver } from '@hookform/resolvers/zod';
import { App as AntdApp, Form } from 'antd';
import { useForm, useWatch } from 'react-hook-form';
import type { InventorySummaryDto, TemplateFieldKindDto, TemplateFormDto } from '../../../../shared/contracts';
import type { GenerationValuesRequest } from '../../../../shared/schemas';
import { failureNotification, publicErrorOf } from '../../../../renderer/lib/invoke-accounting-api';
import { useGenerateDocumentMutation } from '../../api/document-template-api';
import { fieldKindAt, inventoryValue, isInventoryKind, splitFieldsByInventory } from '../../model/template-field-kinds';
import { generationCompleteness } from '../../model/generation-completeness';
import {
  buildGenerationSchema,
  initialGenerationFormValues,
  toGenerationValues,
  type GenerationFormSubmitValues,
  type GenerationFormValues,
} from '../../model/generation-form-schema';
import { GenerationFieldsCard } from './GenerationFieldsCard';
import { GenerationListTable } from './GenerationListTable';
import { InventoryPickButton } from './InventoryPickButton';
import { GenerationSummary } from './GenerationSummary';
import styles from './GenerationForm.module.css';

type Props = {
  readonly form: TemplateFormDto;
  readonly fieldKinds: readonly TemplateFieldKindDto[];
  readonly templateId: string;
  readonly templateName: string;
  readonly initialValues?: GenerationValuesRequest;
  readonly documentId: string | null;
  readonly onGenerated: (result: { readonly id: string; readonly fileName: string }) => void;
};

export function GenerationForm({
  form,
  fieldKinds,
  templateId,
  templateName,
  initialValues,
  documentId,
  onGenerated,
}: Props) {
  const { notification } = AntdApp.useApp();
  const generate = useGenerateDocumentMutation();
  const schema = buildGenerationSchema(form);
  const { control, handleSubmit, formState, setError, setValue } = useForm<
    GenerationFormValues,
    unknown,
    GenerationFormSubmitValues
  >({
    resolver: zodResolver(schema),
    // defaultValues, not values: re-fetching the template after a kind change must not reset typed input.
    defaultValues: initialGenerationFormValues(form, templateName, initialValues),
  });
  const completeness = generationCompleteness(form, useWatch({ control }));

  const fieldGroups = splitFieldsByInventory(form.fields, fieldKinds);

  function fillFieldsFromInventory(item: InventorySummaryDto): void {
    form.fields.forEach((name, index) => {
      const kind = fieldKindAt(fieldKinds, { list: null, name });
      if (isInventoryKind(kind)) setValue(`fields.${index}.value`, inventoryValue(item, kind), { shouldDirty: true });
    });
  }

  function fillRowFromInventory(listIndex: number, rowIndex: number, item: InventorySummaryDto): void {
    form.lists[listIndex].columns.forEach((column, columnIndex) => {
      const kind = fieldKindAt(fieldKinds, { list: form.lists[listIndex].name, name: column });
      if (isInventoryKind(kind)) {
        setValue(`lists.${listIndex}.rows.${rowIndex}.cells.${columnIndex}.value`, inventoryValue(item, kind), { shouldDirty: true });
      }
    });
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
          {fieldGroups.inventory.length > 0 ? (
            <GenerationFieldsCard
              control={control}
              title="Майно"
              entries={fieldGroups.inventory}
              templateId={templateId}
              fieldKinds={fieldKinds}
              action={<InventoryPickButton label="Вибрати майно" onPick={fillFieldsFromInventory}>Вибрати майно</InventoryPickButton>}
            />
          ) : null}
          {fieldGroups.general.length > 0 ? (
            <GenerationFieldsCard control={control} title="Поля" entries={fieldGroups.general} templateId={templateId} fieldKinds={fieldKinds} />
          ) : null}
          {form.lists.map((list, index) => (
            <GenerationListTable
              key={index}
              control={control}
              listIndex={index}
              name={list.name}
              columns={list.columns}
              templateId={templateId}
              fieldKinds={fieldKinds}
              onPickInventory={(rowIndex, item) => fillRowFromInventory(index, rowIndex, item)}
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
