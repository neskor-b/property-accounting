import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

/**
 * Structural state of the database: pages and foreign keys. One shape for two
 * checks — the snapshot before sealing and the working database in the §8.6 report.
 */
export type StructureCheckDto = {
  readonly pages:
    | { readonly status: 'OK' }
    | { readonly status: 'CORRUPT'; readonly problems: readonly string[] };
  readonly references:
    | { readonly status: 'OK' }
    | {
        readonly status: 'VIOLATED';
        readonly problems: readonly ForeignKeyProblemDto[];
        readonly hasMore: boolean;
      };
};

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

export type BackupFailure =
  | {
      readonly code: 'BACKUP_SNAPSHOT_CORRUPT';
      readonly message: string;
      readonly problems: readonly string[];
    }
  | {
      readonly code: 'BACKUP_DESTINATION_UNWRITABLE';
      readonly message: string;
    };

/** A database file ready to be swapped in. Lives next to the working database (decision 88). */
export type DatabaseCandidate = { readonly path: string };

/**
 * A restore from a container always gets an emergency copy at the automatic
 * path (`emergencyCopyPath()`) — a safeguard against a foreign file. A new
 * empty database is the user's choice: `null` when they declined the copy,
 * otherwise the path they chose themselves for saving a copy of the current database.
 */
export type ReplacementSource =
  | { readonly kind: 'BACKUP_CONTAINER'; readonly containerPath: string }
  | { readonly kind: 'EMPTY_DATABASE'; readonly emergencyCopyDestinationPath: string | null };

/** An emergency copy records the state "before the action", so only its structure is reported (decision 83). */
export type EmergencyCopyDto = {
  readonly path: string;
  readonly structure: 'VERIFIED' | 'CORRUPT';
};

/** `null` when the user declined a copy before the new database. */
export type ReplacementReceipt = {
  readonly emergencyCopy: EmergencyCopyDto | null;
};

export type ReplacementFailure =
  | { readonly code: 'RESTORE_NOT_A_BACKUP'; readonly message: string }
  | { readonly code: 'RESTORE_FORMAT_TOO_NEW'; readonly message: string }
  | { readonly code: 'RESTORE_CHECKSUM_MISMATCH'; readonly message: string }
  | { readonly code: 'RESTORE_SCHEMA_MISMATCH'; readonly message: string }
  | {
      readonly code: 'REPLACEMENT_CANDIDATE_CORRUPT';
      readonly message: string;
      readonly problems: readonly string[];
    }
  | { readonly code: 'EMERGENCY_COPY_FAILED'; readonly message: string }
  | { readonly code: 'REPLACEMENT_INTERRUPTED'; readonly message: string };

export interface WorkingDatabaseReplacement {
  prepareCandidate(
    source: ReplacementSource,
  ): Promise<Result<DatabaseCandidate, MaintenanceError>>;
  verifyCandidate(
    candidate: DatabaseCandidate,
  ): Promise<Result<StructureCheckDto, MaintenanceError>>;
  /** The adapter knows the emergency copy path: this is knowledge about where the working database lives. */
  emergencyCopyPath(): string;
  swapWorkingDatabase(
    candidate: DatabaseCandidate,
  ): Promise<Result<null, MaintenanceError>>;
  discardCandidate(candidate: DatabaseCandidate): Promise<void>;
}

export type MaintenanceError = AppError | BackupFailure | ReplacementFailure;

export interface DatabaseSnapshotGateway {
  createSnapshot(): Promise<Result<DatabaseSnapshot, MaintenanceError>>;
  verifySnapshot(
    snapshot: DatabaseSnapshot,
  ): Promise<Result<StructureCheckDto, MaintenanceError>>;
  sealSnapshot(input: {
    readonly snapshot: DatabaseSnapshot;
    readonly destinationPath: string;
  }): Promise<Result<BackupReceipt, MaintenanceError>>;
  discardSnapshot(snapshot: DatabaseSnapshot): Promise<void>;
}

export interface DatabaseIntegrityChecks {
  checkStructure(): Promise<Result<StructureCheckDto, MaintenanceError>>;
}
