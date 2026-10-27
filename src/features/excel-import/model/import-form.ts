import dayjs from 'dayjs';
import {
  emptyMapping,
  type ColumnMapping,
  type ExcelImportRequest,
  type ExcelReconcileRequest,
  type ExistingCardPolicy,
  type ImportDecisions,
  type ReferenceDecision,
  type RowDecision,
  type ValueOverride,
} from '../../../shared/excel-import/contract';

/**
 * Everything the user sets across the steps of both tools. React Hook Form owns it: the file the
 * user picked, the mapping, the import parameters and the review's decisions and typed values.
 * Ids are `''` until chosen; the request builders turn them into `null`.
 */
export type ImportFormValues = {
  readonly filePath: string;
  readonly sheet: string;
  readonly headerRow: number;
  readonly mapping: ColumnMapping;
  readonly parameters: {
    readonly operationTypeId: string;
    /** `YYYY-MM-DD`. */
    readonly operationDate: string;
    readonly basisDocumentId: string;
    readonly existingCardPolicy: ExistingCardPolicy;
    readonly writeOffOperationTypeId: string;
    readonly writeOffBasisDocumentId: string;
  };
  readonly decisions: ImportDecisions;
  readonly overrides: readonly ValueOverride[];
};

export const noDecisions: ImportDecisions = { rows: [], references: [], enrichments: [] };

export function defaultImportFormValues(): ImportFormValues {
  return {
    filePath: '',
    sheet: '',
    headerRow: 1,
    mapping: emptyMapping,
    parameters: {
      operationTypeId: '',
      operationDate: dayjs().format('YYYY-MM-DD'),
      basisDocumentId: '',
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: '',
      writeOffBasisDocumentId: '',
    },
    decisions: noDecisions,
    overrides: [],
  };
}

const idOrNull = (value: string): string | null => (value === '' ? null : value);

function sourceOf(values: ImportFormValues): ExcelReconcileRequest['source'] {
  return { filePath: values.filePath, sheet: values.sheet, headerRow: values.headerRow };
}

export function reconcileRequestOf(values: ImportFormValues): ExcelReconcileRequest {
  return { source: sourceOf(values), mapping: values.mapping };
}

export function importRequestOf(values: ImportFormValues): ExcelImportRequest {
  const { parameters } = values;
  return {
    source: sourceOf(values),
    mapping: values.mapping,
    parameters: {
      operationTypeId: idOrNull(parameters.operationTypeId),
      operationDate: parameters.operationDate,
      basisDocumentId: idOrNull(parameters.basisDocumentId),
      existingCardPolicy: parameters.existingCardPolicy,
      writeOffOperationTypeId: idOrNull(parameters.writeOffOperationTypeId),
      writeOffBasisDocumentId: idOrNull(parameters.writeOffBasisDocumentId),
    },
    // The request schema's arrays are mutable; the form's are readonly.
    decisions: {
      rows: [...values.decisions.rows],
      references: [...values.decisions.references],
      enrichments: [...values.decisions.enrichments],
    },
    overrides: [...values.overrides],
  };
}

/** A decision about one problem of one row replaces an earlier one for the same pair. */
export function withRowDecision(
  decisions: ImportDecisions,
  decision: RowDecision,
): ImportDecisions {
  const kept = decisions.rows.filter(
    (existing) => existing.row !== decision.row || existing.problem !== decision.problem,
  );
  return { ...decisions, rows: [...kept, decision] };
}

/** A decision about one reference name replaces an earlier one for the same field and name. */
export function withReferenceDecision(
  decisions: ImportDecisions,
  decision: ReferenceDecision,
): ImportDecisions {
  const kept = decisions.references.filter(
    (existing) => existing.field !== decision.field || existing.name !== decision.name,
  );
  return { ...decisions, references: [...kept, decision] };
}

/** A typed value replaces an earlier one for the same cell; an empty text removes the override. */
export function withOverride(
  overrides: readonly ValueOverride[],
  override: ValueOverride,
): readonly ValueOverride[] {
  const kept = overrides.filter(
    (existing) => existing.row !== override.row || existing.field !== override.field,
  );
  return override.value.trim() === '' ? kept : [...kept, override];
}
