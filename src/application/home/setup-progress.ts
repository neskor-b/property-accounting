import type {
  SetupProgressDto,
  SetupStepDto,
  ConfigurationCountsDto,
} from '../../shared/home/contract';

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
