import { z } from 'zod';
import type { TemplateFormDto } from '../../../shared/contracts';
import type { GenerationValuesRequest } from '../../../shared/schemas';

// `source` is the nominative text an inflected value came from: switching the case again starts
// from it, so repeated switches never inflect an already inflected text. It is form state only and
// never leaves the form: `toGenerationValues` sends the value alone.
const inflectionSourceSchema = z.object({
  base: z.string(),
  result: z.string(),
  gender: z.enum(['MASCULINE', 'FEMININE']).nullable(),
});
const cellSchema = z.object({ value: z.string(), source: inflectionSourceSchema.nullable() });
// Who was picked for each role (role id → person or inventory card id). Form state only, like `source`:
// it decides nothing in the document and never reaches `toGenerationValues`.
const rolePicksSchema = z.record(z.string(), z.string());

export type InflectionSource = z.infer<typeof inflectionSourceSchema>;

// Text the user typed or kept from a saved document: anything but what the last pick put there.
export function hasManualText(cell: {
  readonly value: string;
  readonly source: InflectionSource | null;
}): boolean {
  return cell.value.trim() !== '' && (cell.source === null || cell.source.result !== cell.value);
}

export const buildGenerationSchema = (form: TemplateFormDto) =>
  z.object({
    title: z
      .string()
      .trim()
      .min(1, 'Укажіть назву документа')
      .max(200, 'Назва має містити не більше 200 символів'),
    rolePicks: rolePicksSchema,
    fields: z.array(cellSchema).length(form.fields.length),
    lists: z
      .array(
        z.object({
          rows: z.array(z.object({ cells: z.array(cellSchema), rolePicks: rolePicksSchema })),
        }),
      )
      .length(form.lists.length)
      .superRefine((lists, context) => {
        form.lists.forEach((list, listIndex) => {
          lists[listIndex]?.rows.forEach((row, rowIndex) => {
            if (row.cells.length !== list.columns.length) {
              context.addIssue({
                code: 'custom',
                path: [listIndex, 'rows', rowIndex, 'cells'],
                message: `Рядок має містити ${list.columns.length} колонок`,
              });
            }
          });
        });
      }),
  });

export type GenerationFormValues = z.input<ReturnType<typeof buildGenerationSchema>>;
export type GenerationFormSubmitValues = z.output<ReturnType<typeof buildGenerationSchema>>;

const ownValue = (values: Record<string, string>, name: string): string =>
  Object.hasOwn(values, name) ? values[name] : '';

export type GenerationRow = GenerationFormValues['lists'][number]['rows'][number];

// A row nobody has touched: "Додати кілька" fills such rows at the end of a list before it adds new ones.
export function isBlankRow(row: GenerationRow): boolean {
  return (
    row.cells.every((cell) => cell.value.trim() === '') && Object.keys(row.rolePicks).length === 0
  );
}

export function initialGenerationFormValues(
  form: TemplateFormDto,
  templateName: string,
  initialValues?: GenerationValuesRequest,
): GenerationFormValues {
  return {
    title: `${templateName} — ${new Intl.DateTimeFormat('uk-UA').format(new Date())}`,
    rolePicks: {},
    fields: form.fields.map((name) => ({
      value: ownValue(initialValues?.fields ?? {}, name),
      source: null,
    })),
    lists: form.lists.map((list) => {
      const rows = Object.hasOwn(initialValues?.lists ?? {}, list.name)
        ? (initialValues?.lists[list.name] ?? [])
        : [];
      return {
        rows: rows.map((row) => ({
          cells: list.columns.map((column) => ({ value: ownValue(row, column), source: null })),
          rolePicks: {},
        })),
      };
    }),
  };
}

export function toGenerationValues(
  form: TemplateFormDto,
  formValues: GenerationFormValues,
): GenerationValuesRequest {
  return {
    fields: Object.fromEntries(
      form.fields.map((name, index) => [name, formValues.fields[index].value]),
    ),
    lists: Object.fromEntries(
      form.lists.map((list, listIndex) => [
        list.name,
        formValues.lists[listIndex].rows.map((row) =>
          Object.fromEntries(
            list.columns.map((column, columnIndex) => [column, row.cells[columnIndex].value]),
          ),
        ),
      ]),
    ),
  };
}
