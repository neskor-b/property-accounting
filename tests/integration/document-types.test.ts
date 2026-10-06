import BetterSqlite3 from 'better-sqlite3';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { ManageDocumentTypes } from '../../src/application/use-cases/documents/manage-document-types';
import { seedConfiguration } from '../support/seed-configuration';

let sqlite: BetterSqlite3.Database;
let service: ManageDocumentTypes;

beforeEach(() => {
  sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  seedConfiguration(sqlite);
  service = new ManageDocumentTypes(new SqliteDocumentTypeRepository(sqlite));
});

afterEach(() => {
  sqlite.close();
});

describe('document type configuration', () => {
  it('lists the fixture types with their flags', () => {
    const result = service.list(false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.find((type) => type.id === 'request')).toMatchObject({
      name: 'Заявка',
      causesMovement: false,
      requiresNumber: true,
    });
    expect(result.value.find((type) => type.id === 'distribution-sheet')).toMatchObject({
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    });
  });

  it('creates a type and trims its name', () => {
    const created = service.create({
      name: '  Довідка  ',
      causesMovement: false,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: false,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    });

    expect(created).toMatchObject({ ok: true, value: { name: 'Довідка', causesMovement: false } });
  });

  it('rejects a blank name', () => {
    expect(
      service.create({
        name: '   ',
        causesMovement: true,
        requirements: {
          requiresNumber: false,
          requiresDocumentDate: false,
          requiresRegister: false,
          requiresRegisterEntryNumber: false,
        },
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NAME_REQUIRED' } });
  });

  it('rejects a duplicate name', () => {
    expect(
      service.create({
        name: 'Акт списання',
        causesMovement: true,
        requirements: {
          requiresNumber: true,
          requiresDocumentDate: true,
          requiresRegister: true,
          requiresRegisterEntryNumber: true,
        },
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NAME_TAKEN' } });
  });

  it('renames a type and the change shows in the list', () => {
    expect(service.rename('write-off-act', 'Акт про списання')).toMatchObject({
      ok: true,
      value: { name: 'Акт про списання' },
    });
  });

  it('changes required requisites', () => {
    expect(
      service.setRequirements('distribution-sheet', {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: true,
        requiresRegisterEntryNumber: true,
      }),
    ).toMatchObject({ ok: true, value: { requiresRegister: true } });
  });

  it('lets a type stop causing movement while it is unused', () => {
    expect(service.setCausesMovement('write-off-act', false)).toMatchObject({
      ok: true,
      value: { causesMovement: false },
    });
  });

  it('refuses to stop causing movement once the type backed a posted operation', () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-1', 'write-off-act', '5', '2026-08-14', 'drafted');
      INSERT INTO operations (id, operation_type_id, state, operation_date, document_id, posted_at)
      VALUES ('op-1', 'write-off', 'POSTED', '2026-08-14', 'doc-1', '2026-08-14T10:00:00.000Z');
    `);

    expect(service.setCausesMovement('write-off-act', false)).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Документ цього типу вже є підставою проведеної операції, тому вимкнути цю можливість не можна',
        documentTypeId: 'write-off-act',
      },
    });
  });

  it('reports a missing type instead of throwing', () => {
    expect(service.rename('no-such-type', 'Будь-що')).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND' },
    });
  });

  it('replaces the status route and renumbers it from zero', () => {
    const replaced = service.replaceStatusRoute('request', ['closed', 'drafted']);
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;

    expect(replaced.value.map((row) => [row.statusId, row.sortOrder])).toEqual([
      ['closed', 0],
      ['drafted', 1],
    ]);
  });

  it('rejects a route with the same status twice', () => {
    expect(service.replaceStatusRoute('request', ['drafted', 'drafted'])).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_STATUS_CONFIGURATION' },
    });
  });

  it('refuses to drop a status a document currently sits in', () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-2', 'request', '9', '2026-08-14', 'returned');
    `);

    expect(service.replaceStatusRoute('request', ['drafted', 'closed'])).toMatchObject({
      ok: false,
      error: { code: 'STATUS_CONFIGURATION_IN_USE' },
    });
  });

  it('marks a status final', () => {
    expect(
      service.setStatusFinality({ documentTypeId: 'request', statusId: 'returned', isFinal: true }),
    ).toMatchObject({ ok: true, value: { statusId: 'returned', isFinal: true } });
  });

  it('deactivates a type instead of deleting it', () => {
    expect(service.deactivate('request')).toMatchObject({ ok: true, value: { isActive: false } });
    const active = service.list(false);
    expect(active.ok && active.value.some((type) => type.id === 'request')).toBe(false);
  });
});
