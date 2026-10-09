import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OperationTypeQueries } from '../../src/application/operation-types/operation-type-queries';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { createOperationTypeCommands } from '../support/operation-type-commands';
import { seedConfiguration } from '../support/seed-configuration';

const openContexts: DatabaseContext[] = [];
const openDirectories = new Set<string>();

function createConfiguredDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-optypes-'));
  openDirectories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  openContexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

function createService() {
  const { sqlite } = createConfiguredDatabase();
  return {
    sqlite,
    commands: createOperationTypeCommands(sqlite),
    queries: new OperationTypeQueries(new SqliteOperationTypeReader(sqlite)),
  };
}

afterEach(() => {
  for (const context of openContexts.splice(0)) {
    context.close();
  }
  for (const directory of openDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  openDirectories.clear();
});

describe('OperationTypeCommands and OperationTypeQueries', () => {
  it('lists the six fixture types', async () => {
    const result = await createService().queries.list({ includeInactive: false });

    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toHaveLength(6);
  });

  it('creates a type bound to a primitive', async () => {
    const result = await createService().commands.create({
      name: 'Повернення з підрозділу',
      primitive: 'TRANSFER',
      basisDocumentRequired: true,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.primitive).toBe('TRANSFER');
  });

  it('rejects a duplicate name', async () => {
    const result = await createService().commands.create({
      name: 'Списання',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
    });

    expect(result.ok === false && result.error.code).toBe('OPERATION_TYPE_NAME_TAKEN');
  });

  it('renames a type', async () => {
    const result = await createService().commands.rename({
      operationTypeId: 'write-off',
      name: 'Акт списання майна',
    });

    expect(result.ok && result.value.name).toBe('Акт списання майна');
  });

  it('rejects renaming to the name of another type', async () => {
    const result = await createService().commands.rename({
      operationTypeId: 'write-off',
      name: 'Надходження ззовні',
    });

    expect(result.ok === false && result.error.code).toBe('OPERATION_TYPE_NAME_TAKEN');
  });

  it('accepts renaming a type to its own current name', async () => {
    const service = createService();
    const current = await service.queries.list({ includeInactive: true });
    const name = current.ok ? current.value.find((type) => type.id === 'write-off')?.name : null;

    const result = await service.commands.rename({
      operationTypeId: 'write-off',
      name: ` ${name ?? ''} `,
    });

    expect(result.ok && result.value.name).toBe(name);
  });

  it('reports a missing type', async () => {
    const result = await createService().commands.rename({
      operationTypeId: 'no-such-type',
      name: 'Будь-що',
    });

    expect(result.ok === false && result.error.code).toBe('OPERATION_TYPE_NOT_FOUND');
  });

  it('deactivates a type', async () => {
    const service = createService();
    expect((await service.commands.deactivate({ operationTypeId: 'issue-consumables' })).ok).toBe(
      true,
    );
    const active = await service.queries.list({ includeInactive: false });
    expect(active.ok && active.value.map(({ id }) => id)).not.toContain('issue-consumables');
  });

  it('lists the fixture allowlist with each type', async () => {
    const result = await createService().queries.list({ includeInactive: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(
      result.value.find((type) => type.id === 'receipt-external')?.allowedDocumentTypeIds,
    ).toEqual(['expense-invoice', 'transfer-act']);
    expect(result.value.find((type) => type.id === 'opening')?.allowedDocumentTypeIds).toEqual([]);
  });

  it('replaces the allowlist', async () => {
    expect(
      await createService().commands.setAllowedDocumentTypes({
        operationTypeId: 'write-off',
        documentTypeIds: ['write-off-act', 'transfer-act', 'write-off-act'],
      }),
    ).toMatchObject({
      ok: true,
      value: { allowedDocumentTypeIds: ['transfer-act', 'write-off-act'] },
    });
  });

  it('refuses a document type that does not cause movement', async () => {
    expect(
      await createService().commands.setAllowedDocumentTypes({
        operationTypeId: 'write-off',
        documentTypeIds: ['request'],
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
        message: 'Для цього типу документа вимкнено можливість бути підставою операції',
        documentTypeId: 'request',
      },
    });
  });

  it('refuses an unknown document type', async () => {
    expect(
      await createService().commands.setAllowedDocumentTypes({
        operationTypeId: 'write-off',
        documentTypeIds: ['no-such-type'],
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NOT_FOUND' } });
  });

  it('keeps the previous allowlist when the replacement write fails', async () => {
    const service = createService();
    const before = await service.queries.list({ includeInactive: true });
    service.sqlite.exec(
      `CREATE TRIGGER fail_allowlist_insert BEFORE INSERT ON operation_type_document_types
       BEGIN SELECT RAISE(ABORT, 'insert refused'); END`,
    );

    const result = await service.commands.setAllowedDocumentTypes({
      operationTypeId: 'receipt-external',
      documentTypeIds: ['write-off-act'],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    service.sqlite.exec('DROP TRIGGER fail_allowlist_insert');
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
  });

  it('reports a failed read as STORAGE_FAILURE', async () => {
    const service = createService();
    service.sqlite.exec('DROP TABLE operation_type_document_types');

    expect(await service.queries.list({ includeInactive: false })).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_FAILURE' },
    });
  });

  it('propagates a programming error instead of reporting a storage failure', async () => {
    const service = createService();
    const prepare = vi.spyOn(service.sqlite, 'prepare').mockImplementation(() => {
      throw new TypeError('type lookup bug');
    });
    try {
      await expect(
        service.commands.deactivate({ operationTypeId: 'write-off' }),
      ).rejects.toThrow(TypeError);
    } finally {
      prepare.mockRestore();
    }
  });
});
