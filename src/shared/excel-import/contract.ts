/**
 * The `excelImport` namespace: four channels over one spreadsheet. `inspect` opens (or re-reads)
 * a file and describes it; `reconcile` compares it with the registry; `preview` and `commit` are
 * the import's review and its write and take the same request, so the screen shows what is
 * written. The file is named by the path main itself handed out; rows never cross to the renderer
 * except as the few sample rows `inspect` returns. Limits, field titles and every request shape
 * live here once; main validates them and the renderer reads the same types.
 */
import { z } from 'zod';
import { isValidCalendarDate } from '../../domain/calendar-date';
import {
  fixedValueFields,
  importFields,
  missingMappings,
  referenceFields,
  type ColumnMapping,
  type ImportField,
  type ImportMode,
  type ReferenceField,
} from '../../domain/excel-import/import-fields';
import {
  cardEnrichmentActions,
  rowProblemKinds,
  type ResolvedImport,
} from '../../domain/excel-import/import-problems';
import type { ReconcileResult } from '../../domain/excel-import/reconcile-statement';
import { defineChannel } from '../ipc/channel';
import { identifierSchema } from '../ipc/identifier';
import { basisDocumentIdsSchema } from '../operation-types/basis-document-policy';

export {
  emptyMapping,
  fixedValueFields,
  importFields,
  missingMappings,
  referenceFields,
} from '../../domain/excel-import/import-fields';
export type {
  ColumnMapping,
  FieldSource,
  ImportField,
  ImportMode,
  MappingGap,
  ReferenceField,
} from '../../domain/excel-import/import-fields';
export type {
  CardEnrichmentAction,
  CardEnrichmentChange,
  CardEnrichmentConflict,
  CardEnrichmentConflictKind,
  CardEnrichmentDecision,
  CardEnrichmentProposal,
  EnrichableField,
  ExistingCardPolicy,
  ImportDecisions,
  ImportTotals,
  ReferenceAction,
  ReferenceDecision,
  ReferenceProblem,
  RejectedDecisions,
  RowAction,
  RowActionKind,
  RowDecision,
  RowProblem,
  RowProblemKind,
} from '../../domain/excel-import/import-problems';
export type {
  ReconcileLine,
  ReconcileResult,
  ReconcileStatus,
  UnitTotals,
} from '../../domain/excel-import/reconcile-statement';
export type { ValueOverride } from '../../domain/excel-import/statement-rows';

export const maxImportFileBytes = 10 * 1024 * 1024;
export const maxImportRows = 5000;
export const maxHeaderRow = 15;
export const sampleRowCount = 5;

/** The field names as the mapping screen and the problem list show them. */
export const importFieldTitles: Readonly<Record<ImportField, string>> = {
  NOMENCLATURE_NUMBER: 'Номенклатурний номер',
  INVENTORY_NUMBER: 'Інвентарний номер',
  NAME: 'Найменування',
  UNIT: 'Одиниця виміру',
  PRICE: 'Ціна за одиницю',
  QUANTITY: 'Кількість',
  LOCATION: 'Місце зберігання',
  PERSON: 'Відповідальна особа',
  BOOK: 'Книга обліку',
  SHEET: 'Аркуш',
  CATEGORY: 'Категорія',
  SOURCE: 'Джерело надходження',
};

const filePathSchema = z.string().min(1).max(1024);
const sheetNameSchema = z.string().min(1).max(200);
const headerRowSchema = z.number().int().min(1).max(maxHeaderRow);

const fieldSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('NONE') }),
  z.strictObject({ kind: z.literal('COLUMN'), column: z.number().int().min(0).max(1000) }),
  z.strictObject({ kind: z.literal('FIXED'), value: z.string().trim().min(1).max(200) }),
]);

const mappingShape = z.strictObject({
  NOMENCLATURE_NUMBER: fieldSourceSchema,
  INVENTORY_NUMBER: fieldSourceSchema,
  NAME: fieldSourceSchema,
  UNIT: fieldSourceSchema,
  PRICE: fieldSourceSchema,
  QUANTITY: fieldSourceSchema,
  LOCATION: fieldSourceSchema,
  PERSON: fieldSourceSchema,
  BOOK: fieldSourceSchema,
  SHEET: fieldSourceSchema,
  CATEGORY: fieldSourceSchema,
  SOURCE: fieldSourceSchema,
});

/** A mapping that gives the tool what it needs and uses one fixed value only where allowed. */
function mappingFor(mode: ImportMode) {
  return mappingShape.superRefine((mapping, context) => {
    for (const field of importFields) {
      if (mapping[field].kind === 'FIXED' && !fixedValueFields.includes(field)) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'Одне значення на весь файл можливе лише для місця, особи й джерела',
        });
      }
    }
    if (missingMappings(mapping, mode).length > 0) {
      context.addIssue({ code: 'custom', message: 'Не всі потрібні колонки співставлено' });
    }
  });
}

const sourceSchema = z.strictObject({
  filePath: filePathSchema,
  sheet: sheetNameSchema,
  headerRow: headerRowSchema,
});

const rowActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('SKIP') }),
  z.strictObject({ kind: z.literal('SET_TO_FILE') }),
  z.strictObject({ kind: z.literal('USE_FIRST_ROW') }),
  z.strictObject({ kind: z.literal('CREATE_NEW_CARD') }),
  z.strictObject({ kind: z.literal('USE_CARD'), nomenclatureNumber: z.string().min(1).max(200) }),
]);

const referenceActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('CREATE') }),
  z.strictObject({ kind: z.literal('USE_EXISTING'), id: identifierSchema }),
  z.strictObject({ kind: z.literal('SKIP_ROWS') }),
]);

/** The 16 lowercase hex digits of `CardEnrichmentProposal.fingerprint`. */
const enrichmentFingerprintSchema = z.string().regex(/^[0-9a-f]{16}$/u);

/** One decision per card: a package is per card and a file has at most `maxImportRows` cards. */
const enrichmentDecisionsSchema = z
  .array(
    z.strictObject({
      cardId: identifierSchema.max(200),
      action: z.enum(cardEnrichmentActions),
      fingerprint: enrichmentFingerprintSchema,
    }),
  )
  .max(maxImportRows)
  .superRefine((decisions, context) => {
    const seen = new Set<string>();
    for (const [position, decision] of decisions.entries()) {
      if (seen.has(decision.cardId)) {
        context.addIssue({
          code: 'custom',
          path: [position, 'cardId'],
          message: 'Рішення про доповнення картки повторюється',
        });
      }
      seen.add(decision.cardId);
    }
  });

const decisionsSchema = z.strictObject({
  rows: z
    .array(
      z.strictObject({
        row: z.number().int().min(1),
        problem: z.enum(rowProblemKinds),
        action: rowActionSchema,
      }),
    )
    .max(maxImportRows * 2),
  references: z
    .array(
      z.strictObject({
        field: z.enum(referenceFields),
        name: z.string().min(1).max(500),
        action: referenceActionSchema,
      }),
    )
    .max(1000),
  enrichments: enrichmentDecisionsSchema,
});

const overridesSchema = z
  .array(
    z.strictObject({
      row: z.number().int().min(1),
      field: z.enum(importFields),
      value: z.string().max(500),
    }),
  )
  .max(maxImportRows * 10);

const parametersSchema = z.strictObject({
  /**
   * `null` until the user picks a type. The review does not read it and must work before the pick;
   * `commit` refuses `null` with a typed failure.
   */
  operationTypeId: identifierSchema.nullable(),
  operationDate: z.string().refine(isValidCalendarDate, 'Дата операції некоректна'),
  basisDocumentIds: basisDocumentIdsSchema,
  existingCardPolicy: z.enum(['SKIP', 'SET_TO_FILE']),
  /** Needed only when the review plans a technical write-off. */
  writeOffOperationTypeId: identifierSchema.nullable(),
  writeOffBasisDocumentIds: basisDocumentIdsSchema,
});

const inspectRequestSchema = z.strictObject({
  filePath: filePathSchema.nullable(),
  sheet: sheetNameSchema.nullable(),
  headerRow: headerRowSchema.nullable(),
});

const reconcileRequestSchema = z.strictObject({
  source: sourceSchema,
  mapping: mappingFor('RECONCILE'),
});

const importRequestSchema = z.strictObject({
  source: sourceSchema,
  mapping: mappingFor('IMPORT'),
  parameters: parametersSchema,
  decisions: decisionsSchema,
  overrides: overridesSchema,
});

export type ExcelInspectRequest = z.infer<typeof inspectRequestSchema>;
export type ExcelReconcileRequest = z.infer<typeof reconcileRequestSchema>;
export type ExcelImportRequest = z.infer<typeof importRequestSchema>;

export type ImportSheetDto = { readonly name: string; readonly rowCount: number };

/** The open file as the mapping screen needs it. */
export type ImportOpenedFileDto = {
  readonly status: 'OPENED';
  /** The path main handed out; the renderer sends it back and nothing else names a file. */
  readonly filePath: string;
  readonly fileName: string;
  readonly sheets: readonly ImportSheetDto[];
  readonly sheet: string;
  /** 1-based number of the heading row (a guess unless the request named one). */
  readonly headerRow: number;
  readonly headers: readonly string[];
  readonly sampleRows: readonly (readonly string[])[];
  readonly suggestedMapping: ColumnMapping;
};

export type ImportInspectOutcomeDto = { readonly status: 'CANCELLED' } | ImportOpenedFileDto;

/** Active records the review offers for «це те саме, що …», per reference book. */
export type ImportReferenceChoicesDto = Readonly<
  Record<ReferenceField, readonly { readonly id: string; readonly name: string }[]>
>;

/** The resolved import without its write plan, plus the records the review may point to. */
export type ImportPreviewDto = Omit<ResolvedImport, 'plan'> & {
  readonly references: ImportReferenceChoicesDto;
};

export type ImportCommitDto = {
  readonly newCards: number;
  readonly existingCardsIncreased: number;
  readonly existingCardsDecreased: number;
  readonly receipts: number;
  readonly writeOffs: number;
  readonly newReferences: number;
  readonly rowsImported: number;
  readonly rowsSkipped: number;
  /** Registry cards whose empty attributes the import filled. */
  readonly cardsEnriched: number;
};

/** The `excelImport` namespace of `AccountingApi`. */
export const excelImportChannels = {
  inspect: defineChannel<ImportInspectOutcomeDto>()({
    name: 'accounting:excel-import:inspect',
    request: inspectRequestSchema,
  }),
  reconcile: defineChannel<ReconcileResult>()({
    name: 'accounting:excel-import:reconcile',
    request: reconcileRequestSchema,
  }),
  preview: defineChannel<ImportPreviewDto>()({
    name: 'accounting:excel-import:preview',
    request: importRequestSchema,
  }),
  commit: defineChannel<ImportCommitDto>()({
    name: 'accounting:excel-import:commit',
    request: importRequestSchema,
  }),
} as const;
