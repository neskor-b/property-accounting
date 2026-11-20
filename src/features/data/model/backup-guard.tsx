import { createContext, useContext } from 'react';
import { snoozeBackupReminder } from './backup-reminder';

/** Why the backup question is asked; each reason has its own copy in `backup-guard-copy.ts`. */
export type BackupGuardReason =
  'REMINDER' | 'EXCEL_IMPORT' | 'BALANCE_REBUILD' | 'BACKUP_MERGE' | 'NEW_DATABASE' | 'RESTORE';

/** The size of an Excel import, shown so the user sees how much one click will write. */
export type ExcelImportScale = {
  readonly newCards: number;
  /** Registry cards whose empty attributes the import fills. */
  readonly cardsEnriched: number;
  readonly receipts: number;
  readonly writeOffs: number;
};

/**
 * One request to protect an action with a backup. A replacement (`NEW_DATABASE`, `RESTORE`) makes
 * its emergency copy itself, so its `run` receives the user's choice; every other action runs after
 * an ordinary backup. `REMINDER` has no action: the backup is the point.
 */
export type BackupGuardRequest =
  | { readonly reason: 'REMINDER' }
  | {
      readonly reason: 'EXCEL_IMPORT';
      readonly scale: ExcelImportScale;
      readonly run: () => Promise<void>;
    }
  | { readonly reason: 'BALANCE_REBUILD' | 'BACKUP_MERGE'; readonly run: () => Promise<void> }
  | {
      readonly reason: 'NEW_DATABASE' | 'RESTORE';
      readonly run: (choice: { readonly createBackup: boolean }) => Promise<void>;
    };

/** `DONE` when the action (or the reminder's backup) ran; `CANCELLED` when nothing was done. */
export type BackupGuardOutcome = 'DONE' | 'CANCELLED';

/** The button the user pressed: «Так, обрати місце» or the reason's decline button. */
export type BackupGuardChoice = 'ACCEPT' | 'DECLINE';

/** Result of the shared «create a backup» action; it never throws. */
export type CreateBackupResult = 'CREATED' | 'CANCELLED' | 'FAILED';

type GuardedActionRequest = Exclude<BackupGuardRequest, { readonly reason: 'REMINDER' }>;

/**
 * Runs the action with nothing to protect: no question, no backup. A replacement is told not to
 * make an emergency copy. A failure of `run` propagates.
 */
export async function runUnguarded(request: GuardedActionRequest): Promise<void> {
  switch (request.reason) {
    case 'NEW_DATABASE':
    case 'RESTORE':
      return request.run({ createBackup: false });
    case 'EXCEL_IMPORT':
    case 'BALANCE_REBUILD':
    case 'BACKUP_MERGE':
      return request.run();
  }
}

/**
 * Plays out the user's choice in the backup modal. A backup that is cancelled or fails stops the
 * action and resolves `CANCELLED`; declining the reminder snoozes it for a day. A failure of `run`
 * propagates to the caller.
 */
export async function playBackupGuardChoice(input: {
  readonly request: BackupGuardRequest;
  readonly choice: BackupGuardChoice;
  readonly createBackup: () => Promise<CreateBackupResult>;
}): Promise<BackupGuardOutcome> {
  const { request, choice } = input;
  switch (request.reason) {
    case 'REMINDER':
      if (choice === 'DECLINE') {
        snoozeBackupReminder(new Date());
        return 'CANCELLED';
      }
      return (await input.createBackup()) === 'CREATED' ? 'DONE' : 'CANCELLED';
    case 'NEW_DATABASE':
    case 'RESTORE':
      await request.run({ createBackup: choice === 'ACCEPT' });
      return 'DONE';
    case 'EXCEL_IMPORT':
    case 'BALANCE_REBUILD':
    case 'BACKUP_MERGE':
      if (choice === 'ACCEPT' && (await input.createBackup()) !== 'CREATED') return 'CANCELLED';
      await request.run();
      return 'DONE';
  }
}

/** What `BackupGuardProvider` gives every component below it. */
export type BackupGuardCapability = {
  readonly guard: (request: BackupGuardRequest) => Promise<BackupGuardOutcome>;
};

/**
 * Carries `BackupGuardProvider`'s capability; `null` means no provider is mounted. Components read
 * it through `useBackupGuard`.
 */
export const BackupGuardContext = createContext<BackupGuardCapability | null>(null);

/**
 * `guard` runs the action at once over an empty database, otherwise asks first; it resolves when
 * the user's choice has played out and rejects with whatever the action's `run` threw. Requires
 * `BackupGuardProvider` above the caller.
 */
export function useBackupGuard(): BackupGuardCapability {
  const capability = useContext(BackupGuardContext);
  if (capability === null) throw new Error('Backup guard provider is missing');
  return capability;
}
