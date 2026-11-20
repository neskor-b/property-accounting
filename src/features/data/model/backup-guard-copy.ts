import { formatUkrainianCount } from '../../../renderer/lib/format-ukrainian-count';
import type { BackupGuardReason, ExcelImportScale } from './backup-guard';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The confirm button reads the same for every reason. */
export const BACKUP_GUARD_ACCEPT_LABEL = 'Так, обрати місце';
/** The cancel button reads the same for every reason; it never runs the action. */
export const BACKUP_GUARD_CANCEL_LABEL = 'Скасувати';

/**
 * The backup modal's copy per reason. `body` holds the fixed paragraphs; the reminder's last-backup
 * line and the import's scale line depend on data and come from the functions below.
 */
export const backupGuardCopy: Record<
  BackupGuardReason,
  { readonly title: string; readonly declineLabel: string; readonly body: readonly string[] }
> = {
  REMINDER: {
    title: 'Час зробити резервну копію',
    declineLabel: 'Відкласти на добу',
    body: ['Зміни відтоді не збережені в копії.'],
  },
  EXCEL_IMPORT: {
    title: 'Створити резервну копію перед імпортом?',
    declineLabel: 'Продовжити без копії',
    body: ['Скасувати імпорт можна лише відновленням резервної копії.'],
  },
  BALANCE_REBUILD: {
    title: 'Створити резервну копію перед відновленням залишків?',
    declineLabel: 'Продовжити без копії',
    body: ['Залишки буде перебудовано з журналу операцій.'],
  },
  BACKUP_MERGE: {
    title: 'Створити резервну копію перед обʼєднанням?',
    declineLabel: 'Продовжити без копії',
    body: [
      'Обʼєднання змінює робочу базу. Скасувати його можна лише відновленням резервної копії.',
    ],
  },
  NEW_DATABASE: {
    title: 'Створити резервну копію перед новою базою?',
    declineLabel: 'Ні, не потрібно',
    body: [
      'Поточні дані буде замінено порожньою базою. Повернутись до них можна лише з резервної копії.',
    ],
  },
  RESTORE: {
    title: 'Створити резервну копію перед відновленням?',
    declineLabel: 'Ні, не потрібно',
    body: [
      'Поточні дані буде замінено вмістом обраної копії. Повернутись до них можна лише з резервної копії.',
    ],
  },
};

/** The reminder's line about the last backup made on this machine; `lastBackupAt` `null` = none. */
export function lastBackupText(input: {
  readonly lastBackupAt: string | null;
  readonly now: Date;
}): string {
  if (input.lastBackupAt === null) return 'Резервних копій на цьому комп’ютері ще не було.';
  const days = Math.max(
    0,
    Math.floor((input.now.getTime() - new Date(input.lastBackupAt).getTime()) / DAY_MS),
  );
  if (days === 0) return 'Остання копія — сьогодні.';
  const count = formatUkrainianCount(days, { one: 'день', few: 'дні', many: 'днів', other: 'дня' });
  return `Остання копія — ${count} тому.`;
}

/** The import's scale line: how many cards, enrichments, receipts and write-offs one click will write. */
export function importScaleText(scale: ExcelImportScale): string {
  return `Нових карток: ${scale.newCards}, доповнених карток: ${scale.cardsEnriched}, надходжень: ${scale.receipts}, списань: ${scale.writeOffs}.`;
}
