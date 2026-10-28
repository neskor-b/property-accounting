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
      basisDocuments: [{ documentTypeId: 'write-off-act', required: true }],
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.primitive).toBe('TRANSFER');
  });

  it('rejects a duplicate name', async () => {
    const result = await createService().commands.create({
      name: 'Списання',
      primitive: 'OUTGOING',
      basisDocuments: [],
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

  it('lists the fixture basis documents with each type', async () => {
    const result = await createService().queries.list({ includeInactive: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(
      result.value
        .find((type) => type.id === 'receipt-external')
        ?.basisDocuments.map((rule) => rule.documentTypeId),
    ).toEqual(['expense-invoice', 'transfer-act']);
    expect(result.value.find((type) => type.id === 'opening')?.basisDocuments).toEqual([]);
  });

  it('creates a type with its basis documents in basis order', async () => {
    const service = createService();
    service.sqlite.exec(`
      UPDATE document_types SET name = 'Акт' WHERE id = 'transfer-act';
      UPDATE document_types SET name = 'Накладна' WHERE id = 'expense-invoice';
      UPDATE document_types SET name = 'Відомість' WHERE id = 'distribution-sheet';
    `);

    const result = await service.commands.create({
      name: 'Нове надходження',
      primitive: 'INCOMING',
      basisDocuments: [
        { documentTypeId: 'transfer-act', required: false },
        { documentTypeId: 'expense-invoice', required: true },
        { documentTypeId: 'distribution-sheet', required: false },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        basisDocuments: [
          {
            documentTypeId: 'expense-invoice',
            documentTypeName: 'Накладна',
            documentTypeIsActive: true,
            required: true,
          },
          {
            documentTypeId: 'transfer-act',
            documentTypeName: 'Акт',
            documentTypeIsActive: true,
            required: false,
          },
          {
            documentTypeId: 'distribution-sheet',
            documentTypeName: 'Відомість',
            documentTypeIsActive: true,
            required: false,
          },
        ],
      },
    });
  });

  it('replaces the whole list with setBasisDocuments', async () => {
    const result = await createService().commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [{ documentTypeId: 'write-off-act', required: false }],
    });

    expect(result).toMatchObject({
      ok: true,
      value: { basisDocuments: [{ documentTypeId: 'write-off-act', required: false }] },
    });
    expect(result.ok && result.value.basisDocuments).toHaveLength(1);
  });

  it('refuses an inactive document type that is not on the list yet', async () => {
    const service = createService();
    service.sqlite.exec("UPDATE document_types SET is_active = 0 WHERE id = 'write-off-act'");
    const before = await service.queries.list({ includeInactive: true });

    const result = await service.commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [{ documentTypeId: 'write-off-act', required: true }],
    });

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_INACTIVE',
        message: 'Тип документа деактивовано',
        documentTypeId: 'write-off-act',
      },
    });
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
  });

  it('keeps an inactive document type that is already on the list', async () => {
    const service = createService();
    service.sqlite.exec("UPDATE document_types SET is_active = 0 WHERE id = 'write-off-act'");

    const result = await service.commands.setBasisDocuments({
      operationTypeId: 'write-off',
      basisDocuments: [{ documentTypeId: 'write-off-act', required: false }],
    });

    expect(result).toMatchObject({
      ok: true,
      value: {
        basisDocuments: [
          { documentTypeId: 'write-off-act', documentTypeIsActive: false, required: false },
        ],
      },
    });
  });

  it('refuses a document type that cannot be a basis', async () => {
    const service = createService();
    const before = await service.queries.list({ includeInactive: true });

    expect(
      await service.commands.setBasisDocuments({
        operationTypeId: 'write-off',
        basisDocuments: [{ documentTypeId: 'request', required: true }],
      }),
    ).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
        message: 'Для цього типу документа вимкнено можливість бути підставою операції',
        documentTypeId: 'request',
      },
    });
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
  });

  it('refuses an unknown document type', async () => {
    const service = createService();
    const before = await service.queries.list({ includeInactive: true });

    expect(
      await service.commands.setBasisDocuments({
        operationTypeId: 'write-off',
        basisDocuments: [{ documentTypeId: 'no-such-type', required: true }],
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_NOT_FOUND' } });
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
  });

  it('keeps the previous list when the replacement write fails', async () => {
    const service = createService();
    const before = await service.queries.list({ includeInactive: true });
    service.sqlite.exec(
      `CREATE TRIGGER fail_allowlist_insert BEFORE INSERT ON operation_type_document_types
       BEGIN SELECT RAISE(ABORT, 'insert refused'); END`,
    );

    const result = await service.commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [{ documentTypeId: 'write-off-act', required: true }],
    });

    expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_FAILURE' } });
    service.sqlite.exec('DROP TRIGGER fail_allowlist_insert');
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
  });

  it('persists separate groups and singles and clears omitted groups', async () => {
    const service = createService();
    const result = await service.commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [{ documentTypeId: 'write-off-act', required: false }],
      basisDocumentGroups: [
        { id: 'transfer', name: 'Передача', documentTypeIds: ['transfer-act', 'expense-invoice'] },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      value: {
        basisDocumentGroups: [
          {
            id: 'transfer',
            name: 'Передача',
            documentTypes: expect.arrayContaining([
              {
                documentTypeId: 'transfer-act',
                documentTypeName: 'Акт приймання-передачі',
                documentTypeIsActive: true,
              },
            ]),
          },
        ],
      },
    });
    const cleared = await service.commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [],
    });
    expect(cleared).toMatchObject({ ok: true, value: { basisDocumentGroups: [] } });
  });

  it('rejects duplicate memberships and ids before any configuration write', async () => {
    const service = createService();
    const before = await service.queries.list({ includeInactive: true });
    for (const basisDocumentGroups of [
      [{ id: 'g', name: 'Поле', documentTypeIds: ['transfer-act', 'expense-invoice'] }],
      [
        { id: 'g', name: 'Поле', documentTypeIds: ['transfer-act', 'distribution-sheet'] },
        { id: 'g', name: 'Друге', documentTypeIds: ['expense-invoice', 'write-off-act'] },
      ],
    ]) {
      const result = await service.commands.setBasisDocuments({
        operationTypeId: 'receipt-external',
        basisDocuments: [{ documentTypeId: 'expense-invoice', required: false }],
        basisDocumentGroups,
      });
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'BASIS_DOCUMENT_CONFIGURATION_INVALID' },
      });
      expect(await service.queries.list({ includeInactive: true })).toEqual(before);
    }
  });

  it('retains inactive members across singles and groups but refuses new inactive members', async () => {
    const service = createService();
    service.sqlite.exec(
      "UPDATE document_types SET is_active = 0 WHERE id IN ('expense-invoice', 'write-off-act')",
    );
    const retained = await service.commands.setBasisDocuments({
      operationTypeId: 'receipt-external',
      basisDocuments: [],
      basisDocumentGroups: [
        { id: 'g', name: 'Поле', documentTypeIds: ['expense-invoice', 'transfer-act'] },
      ],
    });
    expect(retained.ok).toBe(true);
    const before = await service.queries.list({ includeInactive: true });
    expect(
      await service.commands.setBasisDocuments({
        operationTypeId: 'receipt-external',
        basisDocuments: [],
        basisDocumentGroups: [
          { id: 'g', name: 'Поле', documentTypeIds: ['expense-invoice', 'write-off-act'] },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: 'DOCUMENT_TYPE_INACTIVE' } });
    expect(await service.queries.list({ includeInactive: true })).toEqual(before);
    expect(
      (
        await service.commands.setBasisDocuments({
          operationTypeId: 'receipt-external',
          basisDocuments: [{ documentTypeId: 'expense-invoice', required: true }],
        })
      ).ok,
    ).toBe(true);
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
      await expect(service.commands.deactivate({ operationTypeId: 'write-off' })).rejects.toThrow(
        TypeError,
      );
    } finally {
      prepare.mockRestore();
    }
  });
});
