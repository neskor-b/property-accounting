import type { StructureCheckDto, EmergencyCopyDto } from '../../shared/data/contract';
import type { Result } from '../../domain/result';
import type { DataFailure } from './failures';

/** A temporary copy of the working database. The snapshot owns its own folder. */
export type DatabaseSnapshot = {
  readonly path: string;
  readonly directory: string;
  readonly byteLength: number;
};

export type BackupReceipt = {
  readonly path: string;
  readonly byteLength: number;
  readonly createdAt: string;
  readonly schemaStamp: number;
};

/** A database file ready to be swapped in. Lives next to the working database (decision 88). */
export type DatabaseCandidate = { readonly path: string };

/**
 * A copy of the current database before any replacement is made only by the user's
 * choice (§10): `emergencyCopyDestinationPath` is `null` when they declined it,
 * otherwise the path they chose themselves for saving the copy.
 */
export type ReplacementSource =
  | {
      readonly kind: 'BACKUP_CONTAINER';
      readonly containerPath: string;
      readonly emergencyCopyDestinationPath: string | null;
    }
  | { readonly kind: 'EMPTY_DATABASE'; readonly emergencyCopyDestinationPath: string | null };

/**
 * An emergency copy records the state "before the action", so only its structure is reported (decision 83).
 * `emergencyCopy` is `null` when the user declined a copy before the replacement (restore or new database).
 */
export type ReplacementReceipt = {
  readonly emergencyCopy: EmergencyCopyDto | null;
};

export interface WorkingDatabaseReplacement {
  prepareCandidate(source: ReplacementSource): Promise<Result<DatabaseCandidate, DataFailure>>;
  verifyCandidate(candidate: DatabaseCandidate): Promise<Result<StructureCheckDto, DataFailure>>;
  swapWorkingDatabase(candidate: DatabaseCandidate): Promise<Result<null, DataFailure>>;
  discardCandidate(candidate: DatabaseCandidate): Promise<void>;
}

export interface DatabaseSnapshotGateway {
  createSnapshot(): Promise<Result<DatabaseSnapshot, DataFailure>>;
  verifySnapshot(snapshot: DatabaseSnapshot): Promise<Result<StructureCheckDto, DataFailure>>;
  sealSnapshot(input: {
    readonly snapshot: DatabaseSnapshot;
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, DataFailure>>;
  discardSnapshot(snapshot: DatabaseSnapshot): Promise<void>;
}

/** Whether the working database holds anything the user could lose; the seeded example template does not count. */
export interface UserRecordPresence {
  hasUserRecords(): Promise<Result<boolean, DataFailure>>;
}

export interface DatabaseIntegrityChecks {
  checkStructure(): Promise<Result<StructureCheckDto, DataFailure>>;
}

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
