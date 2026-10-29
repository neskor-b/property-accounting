import { z } from 'zod';
import { fillSlots } from './template-roles';
import type {
  GenerationValuesRequest,
  DocumentTemplateDetailsDto,
  TemplateFormDto,
} from '../../../shared/document-templates/contract';

// `source` is the nominative text an inflected value came from: switching the case again starts
// from it, so repeated switches never inflect an already inflected text. It is form state only and
// never leaves the form: `toGenerationValues` sends the value alone.
const inflectionSourceSchema = z.object({
  base: z.string(),
  result: z.string(),
  gender: z.enum(['MASCULINE', 'FEMININE']).nullable(),
});
// `fromOperation` marks a value the chosen operation put there (specification §8.8);
// typing over it keeps the mark, so the cell reads as «змінено вручну».
const cellSchema = z.object({
  value: z.string(),
  source: inflectionSourceSchema.nullable(),
  fromOperation: z.boolean(),
});
// Who was picked for each role (role id → person id; the inventory slot → card id or share key). Form state only, like `source`:
// it decides nothing in the document and never reaches `toGenerationValues`.
const rolePicksSchema = z.record(z.string(), z.string());
// The operation the form is filled from and the option chosen for each target (target key → side,
// date source or line id). Form state only: it becomes the generation source, never a value.
const autofillSchema = z.object({
  operationId: z.string().nullable(),
  choices: z.record(z.string(), z.string()),
});

export type InflectionSource = z.infer<typeof inflectionSourceSchema>;

/** Where one text input of the form lives: a field outside lists or a cell of a list row. */
export type CellPath = `fields.${number}` | `lists.${number}.rows.${number}.cells.${number}`;

/** The RHF address of a field outside lists. */
export const fieldCellPath = (index: number): `fields.${number}` => `fields.${index}`;

/** The RHF address of a cell in a list row; indexes describe its current position only. */
export const listCellPath = (
  list: number,
  row: number,
  column: number,
): `lists.${number}.rows.${number}.cells.${number}` => `lists.${list}.rows.${row}.cells.${column}`;

// Text the user typed or kept from a saved document: anything but what the last pick put there.
export function hasManualText(cell: {
  readonly value: string;
  readonly source: InflectionSource | null;
}): boolean {
  return cell.value.trim() !== '' && (cell.source === null || cell.source.result !== cell.value);
}

/** Whether a cell still holds exactly what the operation put there; an empty operation value counts. */
export function isOperationValue(cell: {
  readonly value: string;
  readonly source: InflectionSource | null;
  readonly fromOperation: boolean;
}): boolean {
  return cell.fromOperation && !hasManualText(cell);
}

export const buildGenerationSchema = (form: TemplateFormDto) =>
  z.object({
    title: z
      .string()
      .trim()
      .min(1, 'Укажіть назву документа')
      .max(200, 'Назва має містити не більше 200 символів'),
    rolePicks: rolePicksSchema,
    autofill: autofillSchema,
    fields: z.array(cellSchema).length(form.fields.length),
    lists: z
      .array(
        z.object({
          rows: z.array(
            z.object({
              cells: z.array(cellSchema),
              rolePicks: rolePicksSchema,
              // A row added for a line of the current source operation.
              fromOperation: z.boolean(),
            }),
          ),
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
export type GenerationCell = GenerationRow['cells'][number];

/** A cell nobody has filled; a new object every call, since the form may write into it. */
export function emptyCell(): GenerationCell {
  return { value: '', source: null, fromOperation: false };
}

// A row nobody has touched: "Додати кілька" fills such rows at the end of a list before it adds new ones.
export function isBlankRow(row: GenerationRow): boolean {
  return (
    row.cells.every((cell) => cell.value.trim() === '') &&
    Object.values(row.rolePicks).every((pick) => (pick ?? '') === '')
  );
}

/** Empty values for every role registered in one scope, before any picker mounts. */
export function emptyRolePicks(keys: readonly (string | null)[]): Record<string, string> {
  return Object.fromEntries(
    keys.filter((key): key is string => key !== null).map((key) => [key, '']),
  );
}

/** Creates a complete RHF baseline, including empty picks for every registered role. */
export function initialGenerationFormValues(
  template: DocumentTemplateDetailsDto,
  initialValues?: GenerationValuesRequest,
): GenerationFormValues {
  const { form } = template;
  const picksFor = (list: string | null, fields: readonly string[]) =>
    emptyRolePicks(fillSlots({ ...template, list, fields }).map((slot) => slot.key));
  return {
    title: `${template.template.name} — ${new Intl.DateTimeFormat('uk-UA').format(new Date())}`,
    rolePicks: picksFor(null, form.fields),
    autofill: { operationId: null, choices: {} },
    fields: form.fields.map((name) => ({
      ...emptyCell(),
      value: ownValue(initialValues?.fields ?? {}, name),
    })),
    lists: form.lists.map((list) => {
      const rows = Object.hasOwn(initialValues?.lists ?? {}, list.name)
        ? (initialValues?.lists[list.name] ?? [])
        : [];
      return {
        rows: rows.map((row) => ({
          cells: list.columns.map((column) => ({ ...emptyCell(), value: ownValue(row, column) })),
          rolePicks: picksFor(list.name, list.columns),
          fromOperation: false,
        })),
      };
    }),
  };
}

export function toGenerationValues(
  form: TemplateFormDto,
  formValues: Pick<GenerationFormValues, 'fields' | 'lists'>,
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
