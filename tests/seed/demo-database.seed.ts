import { existsSync } from 'node:fs';
import { it } from 'vitest';
import { localCalendarDate } from '../../src/infrastructure/local-calendar-date';
import { seedDemoDatabase } from '../support/seed-demo-database';

/** Run by `pnpm seed`, never by `pnpm test`: it writes a file the developer then restores in the app. */
it('writes the demo database', async () => {
  const databasePath = process.env.SEED_DATABASE_PATH;
  if (!databasePath) throw new Error('Вкажіть SEED_DATABASE_PATH');
  if (existsSync(databasePath)) throw new Error('Файл уже існує');
  await seedDemoDatabase({ databasePath, today: localCalendarDate() });
  console.log(`Для відновлення в застосунку: ${databasePath}.pabak`);
});
