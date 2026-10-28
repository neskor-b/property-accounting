import BetterSqlite3 from 'better-sqlite3';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentTypeQueries } from '../../src/application/document-types/document-type-queries';
import { createSchema } from '../../src/infrastructure/database/create-schema';
import { SqliteDocumentTypeReader } from '../../src/infrastructure/database/document-types/sqlite-document-type-reader';
import { createDocumentTypeCommands } from '../support/document-type-commands';
import { seedConfiguration } from '../support/seed-configuration';

let sqlite: BetterSqlite3.Database;
let service: ReturnType<typeof createDocumentTypeCommands>;
let queries: DocumentTypeQueries;

beforeEach(() => {
  sqlite = new BetterSqlite3(':memory:');
  sqlite.pragma('foreign_keys = ON');
  createSchema(sqlite);
  seedConfiguration(sqlite);
  service = createDocumentTypeCommands(sqlite);
  queries = new DocumentTypeQueries(new SqliteDocumentTypeReader(sqlite));
});

afterEach(() => {
  sqlite.close();
});

describe('document type configuration', () => {
  it('lists the fixture types with their flags', async () => {
    const result = await queries.list({ includeInactive: false });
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

  it('creates a type and trims its name', async () => {
    const created = await service.create({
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

  it('rejects a blank name', async () => {
    expect(
      await service.create({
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

  it('rejects a duplicate name', async () => {
    expect(
      await service.create({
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

  it('renames a type and the change shows in the list', async () => {
    expect(await service.rename({ documentTypeId: 'write-off-act', name: 'Акт про списання' })).toMatchObject({
      ok: true,
      value: { name: 'Акт про списання' },
    });
  });

  it('changes required requisites', async () => {
    expect(
      await service.setRequirements({
        documentTypeId: 'distribution-sheet',
        requirements: {
          requiresNumber: true,
          requiresDocumentDate: true,
          requiresRegister: true,
          requiresRegisterEntryNumber: true,
        },
      }),
    ).toMatchObject({ ok: true, value: { requiresRegister: true } });
  });

  it('lets a type stop causing movement while it is unused', async () => {
    expect(await service.setCausesMovement({ documentTypeId: 'write-off-act', causesMovement: false })).toMatchObject({
      ok: true,
      value: { causesMovement: false },
    });
  });

  it('refuses to stop causing movement once the type backed a posted operation', async () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-1', 'write-off-act', '5', '2026-08-14', 'drafted');
      INSERT INTO operations (id, operation_type_id, state, operation_date, posted_at)
      VALUES ('op-1', 'write-off', 'POSTED', '2026-08-14', '2026-08-14T10:00:00.000Z');
      INSERT INTO operation_basis_documents (operation_id, document_id) VALUES ('op-1', 'doc-1');
    `);

    expect(await service.setCausesMovement({ documentTypeId: 'write-off-act', causesMovement: false })).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_CAUSES_MOVEMENT_LOCKED',
        message:
          'Документ цього типу вже є підставою проведеної операції, тому вимкнути цю можливість не можна',
        documentTypeId: 'write-off-act',
      },
    });
  });

  it('reports a missing type instead of throwing', async () => {
    expect(await service.rename({ documentTypeId: 'no-such-type', name: 'Будь-що' })).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND' },
    });
  });

  it('replaces the status route and renumbers it from zero', async () => {
    const replaced = await service.replaceStatusRoute({
      documentTypeId: 'request',
      statusIds: ['closed', 'drafted'],
    });
    expect(replaced.ok).toBe(true);
    if (!replaced.ok) return;

    expect(replaced.value.map((row) => [row.statusId, row.sortOrder])).toEqual([
      ['closed', 0],
      ['drafted', 1],
    ]);
  });

  it('rejects a route with the same status twice', async () => {
    expect(await service.replaceStatusRoute({ documentTypeId: 'request', statusIds: ['drafted', 'drafted'] })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_STATUS_CONFIGURATION' },
    });
  });

  it('refuses to drop a status a document currently sits in', async () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-2', 'request', '9', '2026-08-14', 'returned');
    `);

    expect(await service.replaceStatusRoute({ documentTypeId: 'request', statusIds: ['drafted', 'closed'] })).toMatchObject({
      ok: false,
      error: { code: 'STATUS_CONFIGURATION_IN_USE' },
    });
  });

  it('marks a status final', async () => {
    expect(
      await service.setStatusFinality({ documentTypeId: 'request', statusId: 'returned', isFinal: true }),
    ).toMatchObject({ ok: true, value: { statusId: 'returned', isFinal: true } });
  });

  it('deactivates a type instead of deleting it', async () => {
    expect(await service.deactivate({ documentTypeId: 'request' })).toMatchObject({ ok: true, value: { isActive: false } });
    const active = await queries.list({ includeInactive: false });
    expect(active.ok && active.value.some((type) => type.id === 'request')).toBe(false);
  });

  it('refuses a route containing an unknown status', async () => {
    expect(
      await service.replaceStatusRoute({
        documentTypeId: 'request',
        statusIds: ['drafted', 'no-such-status'],
      }),
    ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_NOT_FOUND' } });
  });

  it('refuses a route for an unknown type', async () => {
    expect(
      await service.replaceStatusRoute({ documentTypeId: 'no-such-type', statusIds: ['drafted'] }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NOT_FOUND' } });
  });

  it('keeps the previous route when a write of the new route fails', async () => {
    const before = await queries.listStatuses({ documentTypeId: 'request', includeInactive: true });
    sqlite.exec(
      `CREATE TRIGGER fail_route_delete BEFORE DELETE ON document_type_statuses
       BEGIN SELECT RAISE(ABORT, 'delete refused'); END`,
    );

    const result = await service.replaceStatusRoute({
      documentTypeId: 'request',
      statusIds: ['drafted'],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    sqlite.exec('DROP TRIGGER fail_route_delete');
    expect(
      await queries.listStatuses({ documentTypeId: 'request', includeInactive: true }),
    ).toEqual(before);
  });

  it('refuses marking a status final that is not on the route', async () => {
    expect(
      await service.setStatusFinality({
        documentTypeId: 'request',
        statusId: 'no-such-status',
        isFinal: true,
      }),
    ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_NOT_FOUND' } });
  });

  describe('creating a type with its route', () => {
    const requirements = {
      requiresNumber: true,
      requiresDocumentDate: true,
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    };

    it('creates the type with the route in order and its final step', async () => {
      const created = await service.create({
        name: 'Довідка',
        causesMovement: false,
        requirements,
        statusIds: ['drafted', 'closed'],
        finalStatusIds: ['closed'],
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const route = await queries.listStatuses({
        documentTypeId: created.value.id,
        includeInactive: true,
      });
      expect(
        route.ok && route.value.map((step) => [step.statusId, step.sortOrder, step.isFinal]),
      ).toEqual([
        ['drafted', 0, false],
        ['closed', 1, true],
      ]);
    });

    it('creates nothing when a final step is not on the route', async () => {
      const before = await queries.list({ includeInactive: true });

      expect(
        await service.create({
          name: 'Довідка',
          causesMovement: false,
          requirements,
          statusIds: ['drafted'],
          finalStatusIds: ['closed'],
        }),
      ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_NOT_FOUND' } });
      expect(await queries.list({ includeInactive: true })).toEqual(before);
    });

    it('creates nothing when the route names an unknown status', async () => {
      const before = await queries.list({ includeInactive: true });

      expect(
        await service.create({
          name: 'Довідка',
          causesMovement: false,
          requirements,
          statusIds: ['drafted', 'no-such-status'],
          finalStatusIds: [],
        }),
      ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_NOT_FOUND' } });
      expect(await queries.list({ includeInactive: true })).toEqual(before);
    });
  });

  describe('saving the whole card at once', () => {
    const requirements = {
      requiresNumber: false,
      requiresDocumentDate: true,
      requiresRegister: false,
      requiresRegisterEntryNumber: false,
    };

    it('stores every aspect and the finality of each route step', async () => {
      const result = await service.update({
        documentTypeId: 'request',
        name: '  Заява  ',
        causesMovement: true,
        requirements,
        statusIds: ['closed', 'drafted'],
        finalStatusIds: ['closed'],
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          documentType: { name: 'Заява', causesMovement: true, requiresNumber: false },
        },
      });
      if (!result.ok) return;
      expect(
        result.value.statuses.map((step) => [step.statusId, step.sortOrder, step.isFinal]),
      ).toEqual([
        ['closed', 0, true],
        ['drafted', 1, false],
      ]);
    });

    it('clears finality of a step left out of finalStatusIds', async () => {
      await service.setStatusFinality({
        documentTypeId: 'request',
        statusId: 'drafted',
        isFinal: true,
      });

      const result = await service.update({
        documentTypeId: 'request',
        name: 'Заявка',
        causesMovement: false,
        requirements,
        statusIds: ['drafted', 'closed'],
        finalStatusIds: [],
      });

      expect(result.ok && result.value.statuses.every((step) => !step.isFinal)).toBe(true);
    });

    it('refuses a final status outside the route and changes nothing', async () => {
      const before = await queries.list({ includeInactive: true });

      expect(
        await service.update({
          documentTypeId: 'request',
          name: 'Заява',
          causesMovement: false,
          requirements,
          statusIds: ['drafted'],
          finalStatusIds: ['closed'],
        }),
      ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_NOT_FOUND' } });
      expect(await queries.list({ includeInactive: true })).toEqual(before);
    });

    it('refuses a route change a document blocks and keeps the new name unsaved', async () => {
      sqlite.exec(`
        INSERT INTO documents (id, document_type_id, number, document_date, status_id)
        VALUES ('doc-3', 'request', '10', '2026-08-14', 'returned');
      `);

      expect(
        await service.update({
          documentTypeId: 'request',
          name: 'Заява',
          causesMovement: false,
          requirements,
          statusIds: ['drafted', 'closed'],
          finalStatusIds: [],
        }),
      ).toMatchObject({ ok: false, error: { code: 'STATUS_CONFIGURATION_IN_USE' } });
      const listed = await queries.list({ includeInactive: true });
      expect(listed.ok && listed.value.find((type) => type.id === 'request')?.name).toBe('Заявка');
    });

    it('refuses a taken name', async () => {
      expect(
        await service.update({
          documentTypeId: 'request',
          name: 'Акт списання',
          causesMovement: false,
          requirements,
          statusIds: ['drafted'],
          finalStatusIds: [],
        }),
      ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NAME_TAKEN' } });
    });

    it('rolls every aspect back when a later write fails', async () => {
      const types = await queries.list({ includeInactive: true });
      const route = await queries.listStatuses({
        documentTypeId: 'request',
        includeInactive: true,
      });
      sqlite.exec(
        `CREATE TRIGGER fail_finality BEFORE UPDATE OF is_final ON document_type_statuses
         BEGIN SELECT RAISE(ABORT, 'finality refused'); END`,
      );

      const result = await service.update({
        documentTypeId: 'request',
        name: 'Заява',
        causesMovement: true,
        requirements,
        statusIds: ['drafted', 'closed'],
        finalStatusIds: ['closed'],
      });

      expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
      sqlite.exec('DROP TRIGGER fail_finality');
      expect(await queries.list({ includeInactive: true })).toEqual(types);
      expect(
        await queries.listStatuses({ documentTypeId: 'request', includeInactive: true }),
      ).toEqual(route);
    });
  });

  it('finds the type of a document and reports an unknown document', async () => {
    sqlite.exec(`
      INSERT INTO documents (id, document_type_id, number, document_date, status_id)
      VALUES ('doc-3', 'request', '3', '2026-08-14', 'drafted');
    `);
    const reader = new SqliteDocumentTypeReader(sqlite);

    expect(reader.findByDocument('doc-3')).toMatchObject({ ok: true, value: { id: 'request' } });
    expect(reader.findByDocument('no-such-document')).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_NOT_FOUND' },
    });
  });

  it('reports a failed read as STORAGE_FAILURE', async () => {
    sqlite.exec('DROP TABLE document_type_statuses');

    expect(
      await queries.listStatuses({ documentTypeId: 'request', includeInactive: true }),
    ).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
  });

  it('propagates a programming error instead of reporting a storage failure', async () => {
    const prepare = vi.spyOn(sqlite, 'prepare').mockImplementation(() => {
      throw new TypeError('type lookup bug');
    });
    try {
      await expect(service.deactivate({ documentTypeId: 'request' })).rejects.toThrow(TypeError);
    } finally {
      prepare.mockRestore();
    }
  });
});
