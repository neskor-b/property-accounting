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

/** Готовий до підміни файл бази. Живе поруч із робочою базою (рішення 88). */
export type DatabaseCandidate = { readonly path: string };

/**
 * Відновлення з контейнера завжди отримує аварійну копію за автоматичним
 * шляхом (`emergencyCopyPath()`) — це страховка від чужого файла. Нова
 * порожня база — вибір користувача: `null`, коли він відмовився від копії,
 * інакше шлях, обраний ним самим для збереження копії поточної бази.
 */
export type ReplacementSource =
  | { readonly kind: 'BACKUP_CONTAINER'; readonly containerPath: string }
  | { readonly kind: 'EMPTY_DATABASE'; readonly emergencyCopyDestinationPath: string | null };

/** Аварійна копія фіксує стан «до дії», тому її структура лише називається (рішення 83). */
export type EmergencyCopyDto = {
  readonly path: string;
  readonly structure: 'VERIFIED' | 'CORRUPT';
};

/** `null`, коли користувач відмовився від копії перед новою базою. */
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
  /** Шлях аварійної копії знає адаптер: це знання про розташування робочої бази. */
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
