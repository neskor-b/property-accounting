import type { ConfigurationCountsDto } from '../../ports/home-query-repository';

/**
 * The accounting setup state is derived, with no state of its own (decision 95): a step
 * is done if the corresponding table has at least one active record. So after
 * the working database is replaced the progress returns by itself, with no separate code.
 */
export type SetupStepId =
  | 'statuses'
  | 'document-types'
  | 'operation-types'
  | 'locations';

export type SetupStepDto = {
  readonly id: SetupStepId;
  readonly done: boolean;
};

export type SetupProgressDto = {
  readonly complete: boolean;
  readonly steps: readonly SetupStepDto[];
};

/**
 * The order of the steps is dictated not by presentation but by foreign keys: a document type route
 * needs statuses, the list of allowed bases of an operation type needs document
 * types, and `balances.location_id NOT NULL` does not let a balance exist without a
 * place. This invisible chain is what the checklist shows.
 */
export function resolveSetupProgress(counts: ConfigurationCountsDto): SetupProgressDto {
  const steps: readonly SetupStepDto[] = [
    { id: 'statuses', done: counts.activeStatusCount > 0 },
    { id: 'document-types', done: counts.activeDocumentTypeCount > 0 },
    { id: 'operation-types', done: counts.activeOperationTypeCount > 0 },
    { id: 'locations', done: counts.activeLocationCount > 0 },
  ];

  return { complete: steps.every((step) => step.done), steps };
}
