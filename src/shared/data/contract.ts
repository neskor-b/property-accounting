import { z } from 'zod';
import { defineChannel } from '../ipc/channel';
import type { BalanceCheckDto, BalanceHealthDto } from '../operations/contract';

export type DatabaseLocationDto = {
  readonly path: string;
};

export type BackupOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'CREATED';
      readonly path: string;
      readonly byteLength: number;
      readonly createdAt: string;
      readonly schemaStamp: number;
    };

/** `emergencyCopy` — `null` when the user declined a copy before the replacement, restore or new database (§10, decision 92). */
export type DatabaseReplacementOutcomeDto =
  | { readonly status: 'CANCELLED' }
  | {
      readonly status: 'REPLACED';
      readonly emergencyCopy: {
        readonly path: string;
        readonly structure: 'VERIFIED' | 'CORRUPT';
      } | null;
    };

export type ForeignKeyProblemDto = {
  readonly table: string;
  readonly rowId: number | null;
  readonly parentTable: string;
  readonly constraintIndex: number;
};

export type DataIntegrityReportDto = {
  readonly checkedAt: string;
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
  readonly balances: BalanceHealthDto;
};

/** `hasUserRecords` is `false` while the database holds nothing but the seeded example template. */
export type UserRecordPresenceDto = { readonly hasUserRecords: boolean };

/** Page and reference integrity read by reports and snapshot verification. */
export type StructureCheckDto = Pick<DataIntegrityReportDto, 'pages' | 'references'>;
export type EmergencyCopyDto = NonNullable<
  Extract<DatabaseReplacementOutcomeDto, { status: 'REPLACED' }>['emergencyCopy']
>;
/** The folder the save dialog opens in; `null` means the documents folder. */
const suggestedDirectorySchema = z.string().max(4096).nullable();
export const dataCreateBackupRequestSchema = z.strictObject({
  suggestedDirectory: suggestedDirectorySchema,
});
export const dataCreateDatabaseRequestSchema = z.strictObject({
  createBackup: z.boolean(),
  suggestedDirectory: suggestedDirectorySchema,
});
export const dataRestoreBackupRequestSchema = z.strictObject({
  createBackup: z.boolean(),
  suggestedDirectory: suggestedDirectorySchema,
});
/** Describes every data-maintenance channel once; destructive work remains in its use case. */
export const dataChannels = {
  rebuildBalances: defineChannel<BalanceCheckDto>()({
    name: 'accounting:data:rebuild-balances',
    request: z.undefined(),
  }),
  getLocation: defineChannel<DatabaseLocationDto>()({
    name: 'accounting:data:get-location',
    request: z.undefined(),
  }),
  revealDatabase: defineChannel<null>()({
    name: 'accounting:data:reveal-database',
    request: z.undefined(),
  }),
  createBackup: defineChannel<BackupOutcomeDto>()({
    name: 'accounting:data:create-backup',
    request: dataCreateBackupRequestSchema,
  }),
  checkIntegrity: defineChannel<DataIntegrityReportDto>()({
    name: 'accounting:data:check-integrity',
    request: z.undefined(),
  }),
  getUserRecordPresence: defineChannel<UserRecordPresenceDto>()({
    name: 'accounting:data:get-user-record-presence',
    request: z.undefined(),
  }),
  restoreBackup: defineChannel<DatabaseReplacementOutcomeDto>()({
    name: 'accounting:data:restore-backup',
    request: dataRestoreBackupRequestSchema,
  }),
  createDatabase: defineChannel<DatabaseReplacementOutcomeDto>()({
    name: 'accounting:data:create-database',
    request: dataCreateDatabaseRequestSchema,
  }),
  relaunch: defineChannel<null>()({ name: 'accounting:data:relaunch', request: z.undefined() }),
} as const;
