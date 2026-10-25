import { useEffect, useState, useSyncExternalStore } from 'react';
import { z } from 'zod';

/**
 * What this machine remembers about backups, kept in the renderer's `localStorage` under one key:
 * when the last real backup was made, since when unsaved changes count, the snooze, the reminder
 * term and the folder dialogs open in. The database keeps no such state (`docs/architecture.md`,
 * «Копія не має стану»); another machine or cleared application data starts from the defaults.
 *
 * Every read and write tolerates a missing, corrupt or unavailable storage: reads fall back to the
 * defaults and a failed write is skipped. Each command notifies the hooks below in every component.
 */

export const BACKUP_REMINDER_TERM_LIMITS = { min: 1, max: 365, default: 7 } as const;

export type BackupReminderLedger = {
  /** Last real backup, for the modal text; `null` when none was made on this machine. */
  readonly lastBackupAt: string | null;
  /** Start of the term: the last backup or replacement, else the first change after it. */
  readonly countFrom: string | null;
  readonly hasUnsavedChanges: boolean;
  readonly snoozedUntil: string | null;
  readonly termDays: number;
  /** Folder of the last backup or emergency copy; `null` lets the system choose. */
  readonly lastDirectory: string | null;
};

export type BackupReminderState =
  { readonly status: 'HIDDEN' } | { readonly status: 'DUE'; readonly lastBackupAt: string | null };

const STORAGE_KEY = 'backup.reminder';
const CHANGE_EVENT = 'backup-reminder-change';
const DAY_MS = 24 * 60 * 60 * 1000;
const REEVALUATION_INTERVAL_MS = 5 * 60 * 1000;

const DEFAULT_LEDGER: BackupReminderLedger = {
  lastBackupAt: null,
  countFrom: null,
  hasUnsavedChanges: false,
  snoozedUntil: null,
  termDays: BACKUP_REMINDER_TERM_LIMITS.default,
  lastDirectory: null,
};

const ledgerSchema = z.object({
  lastBackupAt: z.iso.datetime().nullable(),
  countFrom: z.iso.datetime().nullable(),
  hasUnsavedChanges: z.boolean(),
  snoozedUntil: z.iso.datetime().nullable(),
  termDays: z
    .number()
    .int()
    .min(BACKUP_REMINDER_TERM_LIMITS.min)
    .max(BACKUP_REMINDER_TERM_LIMITS.max),
  lastDirectory: z.string().nullable(),
});

function readStoredLedger(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function parseLedger(stored: string | null): BackupReminderLedger {
  if (stored === null) return DEFAULT_LEDGER;
  try {
    const parsed = ledgerSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : DEFAULT_LEDGER;
  } catch {
    return DEFAULT_LEDGER;
  }
}

function updateLedger(change: (current: BackupReminderLedger) => BackupReminderLedger): void {
  const next = change(parseLedger(readStoredLedger()));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function directoryOf(path: string): string | null {
  const separator = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return separator > 0 ? path.slice(0, separator) : null;
}

function timeOf(isoText: string): number {
  return new Date(isoText).getTime();
}

/** `DUE` once unsaved changes have waited `termDays` since `countFrom` and no snooze is running. */
export function backupReminderState(ledger: BackupReminderLedger, now: Date): BackupReminderState {
  const termReached =
    ledger.countFrom !== null &&
    now.getTime() - timeOf(ledger.countFrom) >= ledger.termDays * DAY_MS;
  const snoozed = ledger.snoozedUntil !== null && timeOf(ledger.snoozedUntil) > now.getTime();
  return ledger.hasUnsavedChanges && termReached && !snoozed
    ? { status: 'DUE', lastBackupAt: ledger.lastBackupAt }
    : { status: 'HIDDEN' };
}

/** Marks the database as changed since the last backup; the term starts at the first change. */
export function recordDataChange(now: Date): void {
  updateLedger((current) => ({
    ...current,
    hasUnsavedChanges: true,
    countFrom: current.countFrom ?? now.toISOString(),
  }));
}

/** A backup was written to `path`: the term restarts and its folder becomes the suggested one. */
export function recordBackup(input: { readonly createdAt: string; readonly path: string }): void {
  updateLedger((current) => ({
    ...current,
    lastBackupAt: input.createdAt,
    countFrom: input.createdAt,
    hasUnsavedChanges: false,
    snoozedUntil: null,
    lastDirectory: directoryOf(input.path) ?? current.lastDirectory,
  }));
}

/**
 * The working database was replaced (restored or created empty): the term restarts without
 * counting as a backup. `copyPath` is the emergency copy made first, `null` when none was made.
 */
export function recordDatabaseReplaced(input: {
  readonly now: Date;
  readonly copyPath: string | null;
}): void {
  updateLedger((current) => ({
    ...current,
    countFrom: input.now.toISOString(),
    hasUnsavedChanges: false,
    snoozedUntil: null,
    lastDirectory:
      (input.copyPath === null ? null : directoryOf(input.copyPath)) ?? current.lastDirectory,
  }));
}

/** Hides the reminder for the next 24 hours. */
export function snoozeBackupReminder(now: Date): void {
  updateLedger((current) => ({
    ...current,
    snoozedUntil: new Date(now.getTime() + DAY_MS).toISOString(),
  }));
}

/** Sets the reminder term; a value that is not an integer within the limits is ignored. */
export function setBackupReminderTermDays(days: number): void {
  if (
    !Number.isInteger(days) ||
    days < BACKUP_REMINDER_TERM_LIMITS.min ||
    days > BACKUP_REMINDER_TERM_LIMITS.max
  ) {
    return;
  }
  updateLedger((current) => ({ ...current, termDays: days }));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** The current ledger; re-renders whenever any command above changes it. */
export function useBackupReminderLedger(): BackupReminderLedger {
  // The snapshot is the stored string, so an unchanged value never re-renders.
  return parseLedger(useSyncExternalStore(subscribe, readStoredLedger));
}

/** Whether the reminder is due now; re-evaluated on every change and every five minutes. */
export function useBackupReminderState(): BackupReminderState {
  const ledger = useBackupReminderLedger();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), REEVALUATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);
  return backupReminderState(ledger, now);
}
