import { join } from 'node:path';

const DATABASE_FILE_NAME = 'property-accounting.sqlite';

export function getDatabasePath(userDataPath: string): string {
  return join(userDataPath, DATABASE_FILE_NAME);
}
