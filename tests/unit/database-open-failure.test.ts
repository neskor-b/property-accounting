import { describe, expect, it } from 'vitest';
import { databaseOpenFailureMessage } from '../../src/main/database-open-failure';

describe('databaseOpenFailureMessage', () => {
  it('keeps the reason and names the file that could not be opened', () => {
    const message = databaseOpenFailureMessage(
      new Error('База даних несумісна з цією версією застосунку. Створіть нову базу.'),
      '/Users/bohdan/Library/property-accounting.sqlite',
    );

    expect(message).toContain('несумісна з цією версією застосунку');
    expect(message).toContain('/Users/bohdan/Library/property-accounting.sqlite');
  });

  it('names the file even when the failure is not an Error', () => {
    const message = databaseOpenFailureMessage('SQLITE_CANTOPEN', '/data/база.sqlite');

    expect(message).toContain('/data/база.sqlite');
    expect(message).toContain('Створіть нову базу');
  });
});
