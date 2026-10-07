const UNKNOWN_REASON =
  'Файл бази не вдалося відкрити. Створіть нову базу або відновіть резервну копію.';

/**
 * §10: an incompatible database explains itself instead of killing the process silently. The reason is given by
 * `createSchema`; the path is appended, because without it the user does not know which
 * file to remove or replace.
 */
export function databaseOpenFailureMessage(error: unknown, databasePath: string): string {
  const reason = error instanceof Error && error.message ? error.message : UNKNOWN_REASON;
  return `${reason}\n\nФайл бази: ${databasePath}`;
}
