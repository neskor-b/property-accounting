import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageOperationTypes } from '../../src/application/use-cases/operations/manage-operation-types';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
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

function createService(): ManageOperationTypes {
  return new ManageOperationTypes(
    new SqliteOperationTypeRepository(createConfiguredDatabase().sqlite),
  );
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

describe('ManageOperationTypes', () => {
  it('lists the six fixture types', () => {
    const result = createService().list(false);

    expect(result.ok).toBe(true);
    expect(result.ok && result.value).toHaveLength(6);
  });

  it('creates a type bound to a primitive', () => {
    const result = createService().create({
      name: 'Повернення з підрозділу',
      primitive: 'TRANSFER',
      basisDocumentRequired: true,
    });

    expect(result.ok).toBe(true);
    expect(result.ok && result.value.primitive).toBe('TRANSFER');
  });

  it('rejects a duplicate name', () => {
    const result = createService().create({
      name: 'Списання',
      primitive: 'OUTGOING',
      basisDocumentRequired: true,
    });

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_TYPE_NAME_TAKEN',
    );
  });

  it('renames a type', () => {
    const result = createService().rename('write-off', 'Акт списання майна');

    expect(result.ok && result.value.name).toBe('Акт списання майна');
  });

  it('reports a missing type', () => {
    const result = createService().rename('no-such-type', 'Будь-що');

    expect(result.ok === false && result.error.code).toBe(
      'OPERATION_TYPE_NOT_FOUND',
    );
  });

  it('deactivates a type', () => {
    const service = createService();
    expect(service.deactivate('issue-consumables').ok).toBe(true);
    const active = service.list(false);
    expect(active.ok && active.value.map(({ id }) => id)).not.toContain(
      'issue-consumables',
    );
  });

  it('lists the fixture allowlist with each type', () => {
    const result = createService().list(false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.find((type) => type.id === 'receipt-external')?.allowedDocumentTypeIds)
      .toEqual(['expense-invoice', 'transfer-act']);
    expect(result.value.find((type) => type.id === 'opening')?.allowedDocumentTypeIds).toEqual([]);
  });

  it('replaces the allowlist', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['write-off-act', 'transfer-act']))
      .toMatchObject({
        ok: true,
        value: { allowedDocumentTypeIds: ['transfer-act', 'write-off-act'] },
      });
  });

  it('refuses a document type that does not cause movement', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['request'])).toEqual({
      ok: false,
      error: {
        code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT',
        message: 'Тип документа не спричиняє руху майна і не може бути підставою операції',
        documentTypeId: 'request',
      },
    });
  });

  it('refuses an unknown document type', () => {
    expect(createService().setAllowedDocumentTypes('write-off', ['no-such-type'])).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_NOT_FOUND' },
    });
  });
});
