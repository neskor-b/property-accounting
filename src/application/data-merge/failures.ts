import type { OperationFailure } from '../operations/failures';

/**
 * Expected refusals of the backup merge. `path` names the copy at fault. The
 * journal and storage failures of the balance rebuild travel through as they
 * are; everything detected after the merge was applied is `MERGE_RESULT_INVALID`
 * and means the transaction was rolled back.
 */
export type MergeFailure =
  | OperationFailure
  | { readonly code: 'MERGE_SOURCE_INVALID'; readonly message: string; readonly path: string }
  | { readonly code: 'MERGE_SCHEMA_UNSUPPORTED'; readonly message: string; readonly path: string }
  | { readonly code: 'MERGE_SOURCE_CHANGED'; readonly message: string; readonly path: string }
  | {
      readonly code: 'MERGE_DECISIONS_INCOMPLETE';
      readonly message: string;
      readonly conflictIds: readonly string[];
    }
  | {
      readonly code: 'MERGE_DECISIONS_INVALID';
      readonly message: string;
      readonly conflictIds: readonly string[];
    }
  | {
      readonly code: 'MERGE_RESULT_INVALID';
      readonly message: string;
      readonly problems: readonly string[];
    };
