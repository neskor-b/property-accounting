import dayjs from 'dayjs';
import { basisDocumentIdsOf, type BasisDocumentChoice } from '../../documents';
import {
  emptyMapping,
  type CardEnrichmentAction,
  type CardEnrichmentDecision,
  type CardEnrichmentProposal,
  type ColumnMapping,
  type ExcelImportRequest,
  type ExcelReconcileRequest,
  type ExistingCardPolicy,
  type ImportDecisions,
  type ImportPreviewDto,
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
    /** The receipts' basis documents: document type id → document id. */
    readonly basisDocuments: BasisDocumentChoice;
    readonly existingCardPolicy: ExistingCardPolicy;
    readonly writeOffOperationTypeId: string;
    /** The write-offs' basis documents: document type id → document id. */
    readonly writeOffBasisDocuments: BasisDocumentChoice;
  };
  /**
   * What the user chose, each with what it was chosen against. `enrichments` holds only the cards
   * the user decided about; `commitRequestOf` adds the reviewed defaults when the import runs.
   */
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
      basisDocuments: {},
      existingCardPolicy: 'SKIP',
      writeOffOperationTypeId: '',
      writeOffBasisDocuments: {},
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
      basisDocumentIds: basisDocumentIdsOf(parameters.basisDocuments),
      existingCardPolicy: parameters.existingCardPolicy,
      writeOffOperationTypeId: idOrNull(parameters.writeOffOperationTypeId),
      writeOffBasisDocumentIds: basisDocumentIdsOf(parameters.writeOffBasisDocuments),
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

/**
 * The decisions with `next` written in: each replaces an earlier decision for the same card, and
 * every other card's decision stays.
 */
export function withEnrichmentDecisions(
  decisions: ImportDecisions,
  next: readonly CardEnrichmentDecision[],
): ImportDecisions {
  const decided = new Set(next.map((decision) => decision.cardId));
  const kept = decisions.enrichments.filter((existing) => !decided.has(existing.cardId));
  return { ...decisions, enrichments: [...kept, ...next] };
}

/**
 * One decision per package of the review, all set to `action` with the fingerprint the review
 * showed. A package with a conflict can only be skipped, so `ADD` leaves it at `SKIP`; main
 * applies the same rule again.
 */
export function enrichmentDecisionsFor(
  proposals: readonly CardEnrichmentProposal[],
  action: CardEnrichmentAction,
): readonly CardEnrichmentDecision[] {
  return proposals.map((proposal) => ({
    cardId: proposal.cardId,
    action: proposal.conflicts.length > 0 ? 'SKIP' : action,
    fingerprint: proposal.fingerprint,
  }));
}

/**
 * The request `commit` receives: the form's request, with exactly one enrichment decision per
 * package the review showed — its effective action and the fingerprint reviewed — so the default
 * «Додати» the screen shows is confirmed too. `review` must be the preview of these very values,
 * neither a placeholder kept from an older request nor one being refetched; anything else would
 * confirm packages the user has not seen.
 */
export function commitRequestOf(
  values: ImportFormValues,
  review: Pick<ImportPreviewDto, 'enrichments'>,
): ExcelImportRequest {
  const request = importRequestOf(values);
  return {
    ...request,
    decisions: {
      ...request.decisions,
      enrichments: review.enrichments.map((proposal) => ({
        cardId: proposal.cardId,
        action: proposal.effective,
        fingerprint: proposal.fingerprint,
      })),
    },
  };
}

/** Whether the review rejected any decision of the form; `commit` refuses to run while one exists. */
export function hasRejectedDecisions(review: Pick<ImportPreviewDto, 'rejectedDecisions'>): boolean {
  const { rows, references, enrichments } = review.rejectedDecisions;
  return rows.length > 0 || references.length > 0 || enrichments.length > 0;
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
