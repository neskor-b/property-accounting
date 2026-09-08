const UNKNOWN_REASON =
  'Файл бази не вдалося відкрити. Створіть нову базу або відновіть резервну копію.';

/**
 * §10: несумісна база пояснює себе, а не вбиває процес мовчки. Причину дає
 * `createSchema`; шлях дописується, бо без нього користувач не знає, який
 * файл прибрати чи замінити.
 */
export function databaseOpenFailureMessage(error: unknown, databasePath: string): string {
  const reason = error instanceof Error && error.message ? error.message : UNKNOWN_REASON;
  return `${reason}\n\nФайл бази: ${databasePath}`;
}
