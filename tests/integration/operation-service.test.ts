import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { RebuildBalances } from '../../src/application/use-cases/operations/rebuild-balances';
import type { OperationDraft } from '../../src/domain/operations';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationJournal } from '../../src/infrastructure/database/sqlite-operation-journal';

const databaseContexts: DatabaseContext[] = [];
const databaseDirectories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-operation-'));
  databaseDirectories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  databaseContexts.push(context);
  return context;
}

function reopenTestDatabase(context: DatabaseContext): DatabaseContext {
  const database = context.sqlite.pragma('database_list') as {
    name: string;
    file: string;
  }[];
  const databasePath = database.find(({ name }) => name === 'main')?.file;
  if (!databasePath) {
    throw new Error('Test database path could not be read');
  }
  context.close();
  const reopened = openDatabase(databasePath);
  databaseContexts.push(reopened);
  return reopened;
}

function seedAccountingReferences(context: DatabaseContext): void {
  context.sqlite.exec(`
    INSERT INTO inventory_items
      (id, inventory_number, name, unit, unit_price_minor)
    VALUES
      ('inventory-a', '10001', 'Стіл', 'шт.', 120000),
      ('inventory-b', '10002', 'Шафа', 'шт.', 180000);

    INSERT INTO locations (id, name)
    VALUES
      ('warehouse', 'Склад'),
      ('unit-a', 'Підрозділ А');

    INSERT INTO responsible_people (id, name)
    VALUES ('person-a', 'Олена Коваль');

    INSERT INTO document_types (id, name)
    VALUES ('document-type', 'Накладна');

    INSERT INTO statuses (id, name)
    VALUES ('posted-status', 'Проведено');

    INSERT INTO document_type_statuses
      (document_type_id, status_id, sort_order)
    VALUES ('document-type', 'posted-status', 0);

    INSERT INTO documents
      (id, document_type_id, number, document_date, status_id)
    VALUES
      ('receipt-document', 'document-type', 'R-1', '2026-08-13', 'posted-status'),
      ('transfer-document', 'document-type', 'T-1', '2026-08-13', 'posted-status'),
      ('writeoff-document', 'document-type', 'W-1', '2026-08-13', 'posted-status');
  `);
}

type OperationMetadata = Pick<OperationDraft, 'operationDate' | 'note'>;

function postedDraft(
  draft: Omit<
    OperationDraft,
    'state' | 'operationDate' | 'note'
  > & Partial<OperationMetadata>,
): OperationDraft {
  return {
    ...draft,
    state: 'POSTED',
    operationDate: draft.operationDate ?? '2026-08-13',
    note: draft.note ?? null,
  };
}

function readAllBalances(context: DatabaseContext): unknown[] {
  return context.sqlite
    .prepare(
      `SELECT
         inventory_item_id AS inventoryItemId,
         location_id AS locationId,
         responsible_person_id AS personId,
         quantity
       FROM balances
       ORDER BY inventory_item_id, location_id, responsible_person_id`,
    )
    .all();
}

function createOperationService(context: DatabaseContext): PostOperation {
  return new PostOperation(new SqliteOperationRepository(context.sqlite));
}

async function postReceiptAndTransfer(
  context: DatabaseContext,
): Promise<{ receiptId: string; transferId: string }> {
  const service = createOperationService(context);
  const receipt = await service.execute(
    postedDraft({
      kind: 'RECEIPT',
      documentId: 'receipt-document',
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
    }),
  );
  const transfer = await service.execute(
    postedDraft({
      kind: 'TRANSFER',
      documentId: 'transfer-document',
      source: { locationId: 'warehouse', personId: null },
      destination: { locationId: 'unit-a', personId: 'person-a' },
      lines: [{ inventoryItemId: 'inventory-a', quantity: 4 }],
    }),
  );

  if (!receipt.ok || !transfer.ok) {
    throw new Error('Operation fixture could not be posted');
  }
  return { receiptId: receipt.value.id, transferId: transfer.value.id };
}

afterEach(() => {
  for (const context of databaseContexts.splice(0)) {
    context.close();
  }
  for (const directory of databaseDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
  databaseDirectories.clear();
});

describe('transactional operation service', () => {
  it('rejects a basis document for opening stock without mutating journal or balances', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const opening = await service.execute(postedDraft({ kind: 'OPENING', documentId: null, source: null, destination: { locationId: 'warehouse', personId: null }, lines: [{ inventoryItemId: 'inventory-a', quantity: 2 }] }));
    if (!opening.ok) throw new Error('fixture');
    const before = readAllBalances(context);

    const linked = await service.setBasisDocument(opening.value.id, 'receipt-document');

    expect(linked).toMatchObject({ ok: false, error: { code: 'DOCUMENT_NOT_ALLOWED' } });
    expect(readAllBalances(context)).toEqual(before);
    expect(context.sqlite.prepare(`SELECT document_id AS documentId, updated_at AS updatedAt FROM operations WHERE id = ?`).get(opening.value.id)).toEqual({ documentId: null, updatedAt: opening.value.updatedAt });
    expect(context.sqlite.pragma('foreign_key_check')).toEqual([]);
  });
  it('posts receipt, transfer, and write-off with correct balances and document-linked ledger rows', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = new PostOperation(
      new SqliteOperationRepository(context.sqlite),
    );

    const receipt = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    const transfer = await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 4 }],
      }),
    );
    const writeoff = await service.execute(
      postedDraft({
        kind: 'WRITEOFF',
        documentId: 'writeoff-document',
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantity: 1 }],
      }),
    );

    expect(receipt).toMatchObject({ ok: true });
    expect(transfer).toMatchObject({ ok: true });
    expect(writeoff).toMatchObject({ ok: true });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'unit-a',
        personId: 'person-a',
        quantity: 3,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 6,
      },
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT SUM(quantity) AS quantity
           FROM balances
           WHERE inventory_item_id = 'inventory-a'`,
        )
        .get(),
    ).toEqual({ quantity: 9 });
    expect(
      context.sqlite
        .prepare(
          `SELECT operations.kind, operations.document_id AS documentId
           FROM operation_lines
           JOIN operations ON operations.id = operation_lines.operation_id
           ORDER BY operations.kind`,
        )
        .all(),
    ).toEqual([
      { kind: 'RECEIPT', documentId: 'receipt-document' },
      { kind: 'TRANSFER', documentId: 'transfer-document' },
      { kind: 'WRITEOFF', documentId: 'writeoff-document' },
    ]);
  });

  it('rolls back every line when one transfer line exceeds its balance', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite.exec(`
      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity)
      VALUES
        ('inventory-a', 'warehouse', NULL, 10),
        ('inventory-b', 'warehouse', NULL, 5);
    `);
    const before = readAllBalances(context);
    const service = new PostOperation(
      new SqliteOperationRepository(context.sqlite),
    );

    const result = await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [
          { inventoryItemId: 'inventory-a', quantity: 2 },
          { inventoryItemId: 'inventory-b', quantity: 999 },
        ],
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });
    expect(readAllBalances(context)).toEqual(before);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 0 });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operation_lines')
        .get(),
    ).toEqual({ count: 0 });
  });

  it('edits a posted operation by reversing its old effect before applying the replacement', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const { transferId } = await postReceiptAndTransfer(context);
    context.sqlite
      .prepare(
        `UPDATE operations
         SET created_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run('2099-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z', transferId);
    const service = createOperationService(context);

    const result = await service.update(
      transferId,
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 6 }],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        id: transferId,
        createdAt: '2099-01-01T00:00:00.000Z',
        lines: [{ inventoryItemId: 'inventory-a', quantity: 6 }],
      },
    });
    if (result.ok) {
      expect(result.value.updatedAt).not.toBe('2099-01-01T00:00:00.000Z');
    }
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'unit-a',
        personId: 'person-a',
        quantity: 6,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 4,
      },
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT inventory_item_id AS inventoryItemId, quantity
           FROM operation_lines
           WHERE operation_id = ?`,
        )
        .all(transferId),
    ).toEqual([{ inventoryItemId: 'inventory-a', quantity: 6 }]);
  });

  it('advances updatedAt when an edit occurs within the creation clock tick', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const repository = new SqliteOperationRepository(context.sqlite, {
      createId: () => `operation-test-id-${nextId++}`,
      now: () => '2026-08-13T10:00:00.000Z',
    });
    const service = new PostOperation(repository);
    const posted = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    if (!posted.ok) {
      throw new Error('Operation fixture could not be posted');
    }

    const updated = await service.update(
      posted.value.id,
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 8 }],
      }),
    );

    expect(updated).toMatchObject({
      ok: true,
      value: {
        createdAt: '2026-08-13T10:00:00.000Z',
        updatedAt: '2026-08-13T10:00:00.001Z',
      },
    });
    expect(
      context.sqlite
        .prepare(
          `SELECT created_at AS createdAt, updated_at AS updatedAt
           FROM operations WHERE id = ?`,
        )
        .get(posted.value.id),
    ).toEqual({
      createdAt: '2026-08-13T10:00:00.000Z',
      updatedAt: '2026-08-13T10:00:00.001Z',
    });
  });

  it('rolls back an edit whose replacement would overdraw the restored source balance', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const { transferId } = await postReceiptAndTransfer(context);
    const beforeBalances = readAllBalances(context);
    const beforeOperation = context.sqlite
      .prepare(
        `SELECT kind, document_id AS documentId, updated_at AS updatedAt
         FROM operations WHERE id = ?`,
      )
      .get(transferId);
    const beforeLines = context.sqlite
      .prepare(
        `SELECT inventory_item_id AS inventoryItemId, quantity
         FROM operation_lines WHERE operation_id = ?`,
      )
      .all(transferId);

    const result = await createOperationService(context).update(
      transferId,
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'writeoff-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 11 }],
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
    expect(
      context.sqlite
        .prepare(
          `SELECT kind, document_id AS documentId, updated_at AS updatedAt
           FROM operations WHERE id = ?`,
        )
        .get(transferId),
    ).toEqual(beforeOperation);
    expect(
      context.sqlite
        .prepare(
          `SELECT inventory_item_id AS inventoryItemId, quantity
           FROM operation_lines WHERE operation_id = ?`,
        )
        .all(transferId),
    ).toEqual(beforeLines);
  });

  it('rolls back an edit that would invalidate later transfers after stock returned', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const receipt = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    if (!receipt.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    const beforeBalances = readAllBalances(context);
    const beforeReceipt = context.sqlite
      .prepare(
        `SELECT operations.updated_at AS updatedAt, operation_lines.quantity
         FROM operations
         JOIN operation_lines ON operation_lines.operation_id = operations.id
         WHERE operations.id = ?`,
      )
      .get(receipt.value.id);

    const result = await service.update(
      receipt.value.id,
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 1 }],
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
    expect(
      context.sqlite
        .prepare(
          `SELECT operations.updated_at AS updatedAt, operation_lines.quantity
           FROM operations
           JOIN operation_lines ON operation_lines.operation_id = operations.id
           WHERE operations.id = ?`,
        )
        .get(receipt.value.id),
    ).toEqual(beforeReceipt);
  });

  it('rejects deletion that would invalidate downstream balances and deletes a safe posted operation', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const { receiptId, transferId } = await postReceiptAndTransfer(context);
    const beforeBalances = readAllBalances(context);
    const service = createOperationService(context);

    const unsafeDeletion = await service.deletePosted(receiptId);

    expect(unsafeDeletion).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 2 });

    expect(await service.deletePosted(transferId)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'unit-a',
        personId: 'person-a',
        quantity: 0,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 10,
      },
    ]);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 1 });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operation_lines')
        .get(),
    ).toEqual({ count: 1 });
  });

  it('rejects deleting an upstream receipt when later transfers returned its stock', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const receipt = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    if (!receipt.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    const beforeBalances = readAllBalances(context);

    const result = await service.deletePosted(receipt.value.id);

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 3 });
  });

  it('advances affected balance timestamps when deleting under a fixed clock', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const service = new PostOperation(
      new SqliteOperationRepository(context.sqlite, {
        createId: () => `delete-timestamp-id-${nextId++}`,
        now: () => '2026-08-13T10:00:00.000Z',
      }),
    );
    await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    const transfer = await service.execute(
      postedDraft({
        kind: 'TRANSFER',
        documentId: 'transfer-document',
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 4 }],
      }),
    );
    if (!transfer.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    expect(
      context.sqlite
        .prepare(
          `SELECT DISTINCT updated_at AS updatedAt
           FROM balances
           ORDER BY updated_at`,
        )
        .all(),
    ).toEqual([{ updatedAt: '2026-08-13T10:00:00.001Z' }]);

    expect(await service.deletePosted(transfer.value.id)).toEqual({
      ok: true,
      value: undefined,
    });

    expect(
      context.sqlite
        .prepare(
          `SELECT DISTINCT updated_at AS updatedAt
           FROM balances
           ORDER BY updated_at`,
        )
        .all(),
    ).toEqual([{ updatedAt: '2026-08-13T10:00:00.002Z' }]);
  });

  it('rebuilds corrupted balances from the posted journal and reports the prior mismatch', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    await postReceiptAndTransfer(context);
    await service.execute(
      postedDraft({
        kind: 'WRITEOFF',
        documentId: 'writeoff-document',
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantity: 1 }],
      }),
    );
    context.sqlite.exec(`
      UPDATE balances
      SET quantity = 999
      WHERE inventory_item_id = 'inventory-a' AND location_id = 'warehouse';
      DELETE FROM balances
      WHERE inventory_item_id = 'inventory-a' AND location_id = 'unit-a';
    `);
    const rebuild = new RebuildBalances(
      new SqliteOperationRepository(context.sqlite),
    );

    expect(await rebuild.execute()).toEqual({
      ok: true,
      value: {
        wasConsistent: false,
        operationCount: 3,
        balanceCount: 2,
      },
    });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'unit-a',
        personId: 'person-a',
        quantity: 3,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 6,
      },
    ]);
    expect(await rebuild.execute()).toEqual({
      ok: true,
      value: {
        wasConsistent: true,
        operationCount: 3,
        balanceCount: 2,
      },
    });
    expect(context.sqlite.pragma('integrity_check', { simple: true })).toBe('ok');
  });

  it('does not swap balances when chronological journal replay would become negative', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    await createOperationService(context).execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );
    context.sqlite.exec(`
      INSERT INTO operations (
        id, kind, state, operation_date, document_id,
        source_location_id, created_at, updated_at
      ) VALUES (
        'earlier-writeoff', 'WRITEOFF', 'POSTED', '2025-01-01',
        'writeoff-document', 'warehouse',
        '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z'
      );
      INSERT INTO operation_lines (
        id, operation_id, inventory_item_id, quantity, created_at
      ) VALUES (
        'earlier-writeoff-line', 'earlier-writeoff', 'inventory-a', 1,
        '2025-01-01T00:00:00.000Z'
      );
    `);
    const before = readAllBalances(context);

    const result = await new RebuildBalances(
      new SqliteOperationRepository(context.sqlite),
    ).execute();

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL' },
    });
    expect(readAllBalances(context)).toEqual(before);
  });

  it('returns a typed reference failure without inserting journal rows', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);

    const result = await createOperationService(context).execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'missing-inventory', quantity: 1 }],
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'REFERENCE_NOT_FOUND',
        message: 'Пов’язаний запис не знайдено',
        referenceType: 'INVENTORY_ITEM',
        referenceId: 'missing-inventory',
      },
    });
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 0 });
  });

  it('translates unexpected SQLite failures without leaking infrastructure details', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    context.close();

    const result = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 1 }],
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
  });

  it('round-trips business date and note through post, find, edit, and rebuild', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const repository = new SqliteOperationRepository(context.sqlite);
    const service = new PostOperation(repository);

    const posted = await service.execute(
      postedDraft({
        kind: 'RECEIPT',
        operationDate: '2024-02-29',
        note: 'Отримано за річною заявкою',
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 10 }],
      }),
    );

    expect(posted).toMatchObject({
      ok: true,
      value: {
        operationDate: '2024-02-29',
        note: 'Отримано за річною заявкою',
      },
    });
    if (!posted.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    const journal = new SqliteOperationJournal(context.sqlite, () => 'unused');
    expect(journal.find(posted.value.id)).toMatchObject({
      operationDate: '2024-02-29',
      note: 'Отримано за річною заявкою',
    });

    const updated = await service.update(
      posted.value.id,
      postedDraft({
        kind: 'RECEIPT',
        operationDate: '2026-12-31',
        note: null,
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 8 }],
      }),
    );

    expect(updated).toMatchObject({
      ok: true,
      value: { operationDate: '2026-12-31', note: null },
    });
    expect(await new RebuildBalances(repository).execute()).toMatchObject({
      ok: true,
    });
    expect(journal.find(posted.value.id)).toMatchObject({
      operationDate: '2026-12-31',
      note: null,
    });
    expect(
      context.sqlite
        .prepare(
          `SELECT operation_date AS operationDate, note
           FROM operations WHERE id = ?`,
        )
        .get(posted.value.id),
    ).toEqual({ operationDate: '2026-12-31', note: null });
  });

  it('migrates base-writer timestamps before find, edit, rebuild, and delete', async () => {
    let context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite.exec(`
      INSERT INTO operations (
        id, kind, state, operation_date, document_id,
        destination_location_id, created_at, updated_at
      ) VALUES
        (
          'legacy-receipt-a', 'RECEIPT', 'POSTED',
          '2026-08-03T09:00:00.123Z', 'receipt-document', 'warehouse',
          '2026-08-03T09:00:00.123Z', '2026-08-03T09:00:00.123Z'
        ),
        (
          'legacy-receipt-b', 'RECEIPT', 'POSTED',
          '2026-08-04T10:30:00.456Z', 'receipt-document', 'warehouse',
          '2026-08-04T10:30:00.456Z', '2026-08-04T10:30:00.456Z'
        );
      INSERT INTO operation_lines (
        id, operation_id, inventory_item_id, quantity, created_at
      ) VALUES
        (
          'legacy-line-a', 'legacy-receipt-a', 'inventory-a', 10,
          '2026-08-03T09:00:00.123Z'
        ),
        (
          'legacy-line-b', 'legacy-receipt-b', 'inventory-a', 5,
          '2026-08-04T10:30:00.456Z'
        );
      INSERT INTO balances (
        inventory_item_id, location_id, responsible_person_id,
        quantity, updated_at
      ) VALUES (
        'inventory-a', 'warehouse', NULL, 15,
        '2026-08-04T10:30:00.456Z'
      );
      UPDATE app_metadata SET value = '2' WHERE key = 'schema_version';
    `);

    context = reopenTestDatabase(context);
    expect(
      context.sqlite
        .prepare("SELECT value FROM app_metadata WHERE key = 'schema_version'")
        .get(),
    ).toEqual({ value: '4' });
    const journal = new SqliteOperationJournal(context.sqlite, () => 'unused');
    expect(journal.find('legacy-receipt-a')).toMatchObject({
      operationDate: '2026-08-03',
      note: null,
    });
    expect(journal.find('legacy-receipt-b')).toMatchObject({
      operationDate: '2026-08-04',
      note: null,
    });

    const repository = new SqliteOperationRepository(context.sqlite);
    const service = new PostOperation(repository);
    expect(
      await service.update(
        'legacy-receipt-a',
        postedDraft({
          kind: 'RECEIPT',
          operationDate: '2026-09-01',
          note: 'Уточнено після міграції',
          documentId: 'receipt-document',
          source: null,
          destination: { locationId: 'warehouse', personId: null },
          lines: [{ inventoryItemId: 'inventory-a', quantity: 8 }],
        }),
      ),
    ).toMatchObject({
      ok: true,
      value: {
        operationDate: '2026-09-01',
        note: 'Уточнено після міграції',
      },
    });
    expect(await new RebuildBalances(repository).execute()).toMatchObject({
      ok: true,
      value: { wasConsistent: true, operationCount: 2, balanceCount: 1 },
    });
    expect(await service.deletePosted('legacy-receipt-b')).toEqual({
      ok: true,
      value: undefined,
    });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 8,
      },
    ]);
  });

  it.each([
    '2026-02-29',
    '2024-02-30',
    '2026-2-03',
    '0000-01-01',
    '2026-01-01T00:00:00.000Z',
  ])('rejects invalid operation date %j without writing', async (operationDate) => {
    const context = openTestDatabase();
    seedAccountingReferences(context);

    const result = await createOperationService(context).execute(
      postedDraft({
        kind: 'RECEIPT',
        operationDate,
        note: null,
        documentId: 'receipt-document',
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantity: 1 }],
      }),
    );

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'OPERATION_DATE_INVALID',
        message: 'Дата операції має бути календарною датою у форматі YYYY-MM-DD',
      },
    });
    expect(readAllBalances(context)).toEqual([]);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 0 });
  });
});
