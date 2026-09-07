import type { Result } from '../../domain/result';
import type { AppError } from './operation-repository';

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

/**
 * Структурний стан бази: сторінки й зовнішні ключі. Одна форма на дві
 * перевірки — знімка перед запечатуванням і робочої бази у звіті §8.6.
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

/** Тимчасова копія робочої бази. Знімок володіє власною текою. */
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

export type MaintenanceError = AppError | BackupFailure;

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
