import type { Result } from '../../domain/result';

export type ServiceDateTransitionError = {
  readonly code:
    | 'TRANSITION_SCHEMA_UNSUPPORTED'
    | 'TRANSITION_SOURCE_INVALID'
    | 'TRANSITION_QUANTITY_OVERFLOW'
    | 'TRANSITION_VERIFICATION_FAILED'
    | 'TRANSITION_STORAGE_FAILURE';
  readonly message: string;
};
export type ServiceDateTransitionReceipt = {
  readonly status: 'CONVERTED' | 'ALREADY_CURRENT';
  readonly operationCount: number;
  readonly balanceCount: number;
};
/** Converts and verifies only an isolated candidate inside the caller-owned transaction. */
export interface ServiceDateTransitionRepository<Transaction> {
  inspect(transaction: Transaction): Result<'LEGACY' | 'CURRENT', ServiceDateTransitionError>;
  convert(transaction: Transaction): Result<void, ServiceDateTransitionError>;
  verify(
    transaction: Transaction,
  ): Result<ServiceDateTransitionReceipt, ServiceDateTransitionError>;
}
