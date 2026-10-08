import { randomUUID } from 'node:crypto';
import { localCalendarDate } from '../../src/infrastructure/local-calendar-date';

/** The clock `OperationCommands` gets in production, for tests that need no control over it. */
export const operationClock = {
  createId: randomUUID,
  today: localCalendarDate,
};
