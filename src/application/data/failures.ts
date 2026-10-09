import type { OperationFailure } from '../operations/failures';
type BackupRefusal =
  | {
      readonly code: 'BACKUP_SNAPSHOT_CORRUPT';
      readonly message: string;
      readonly problems: readonly string[];
    }
  | {
      readonly code: 'BACKUP_DESTINATION_UNWRITABLE';
      readonly message: string;
    };

type ReplacementRefusal =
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

/** Expected maintenance refusals, including journal reconciliation errors. */
export type DataFailure = OperationFailure | BackupRefusal | ReplacementRefusal;
