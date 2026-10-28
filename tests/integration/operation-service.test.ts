import type BetterSqlite3 from 'better-sqlite3';
import {
  checkFixtureBalances,
  createOperationCommands,
  createOperationFixture,
} from '../support/operation-fixture';
import type { OperationCommands } from '../../src/application/operations/operation-commands';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allocateLineValue } from '../../src/domain/inventory/inventory';
import type { OperationDraft } from '../../src/domain/operations/operations';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteOperationJournal } from '../../src/infrastructure/database/operations/sqlite-operation-journal';
import { seedConfiguration } from '../support/seed-configuration';
import { operationClock } from '../support/operation-clock';

const databaseContexts: DatabaseContext[] = [];
const databaseDirectories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-operation-'));
  databaseDirectories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  databaseContexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

function seedAccountingReferences(context: DatabaseContext): void {
  context.sqlite.exec(`
    INSERT INTO inventory_items
      (id, nomenclature_number, name, unit, unit_price_minor)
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

    UPDATE operation_type_document_types SET is_required = 0
    WHERE operation_type_id IN ('receipt-external', 'issue-to-unit', 'write-off');
    INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required)
    VALUES
      ('receipt-external', 'document-type', 1),
      ('issue-to-unit', 'document-type', 1),
      ('write-off', 'document-type', 1);
  `);
}

type OperationMetadata = Pick<OperationDraft, 'operationDate' | 'note'>;

function postedDraft(
  draft: Omit<OperationDraft, 'state' | 'operationDate' | 'note'> & Partial<OperationMetadata>,
): OperationDraft {
  return {
    ...draft,
    state: 'POSTED',
    operationDate: draft.operationDate ?? '2026-08-13',
    note: draft.note ?? null,
  };
}

function draftOperation(
  draft: Omit<OperationDraft, 'state' | 'operationDate' | 'note'> & Partial<OperationMetadata>,
): OperationDraft {
  return {
    ...draft,
    state: 'DRAFT',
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
         quantity_milli AS quantity
       FROM balances
       ORDER BY inventory_item_id, location_id, responsible_person_id`,
    )
    .all();
}

function createOperationService(
  context: DatabaseContext,
  clock: typeof operationClock = operationClock,
): OperationCommands<BetterSqlite3.Database> {
  return createOperationCommands(createOperationFixture(context.sqlite), clock);
}

async function postReceiptAndTransfer(
  context: DatabaseContext,
): Promise<{ receiptId: string; transferId: string }> {
  const service = createOperationService(context);
  const receipt = await service.post(
    postedDraft({
      operationTypeId: 'receipt-external',
      basisDocumentIds: ['receipt-document'],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
    }),
  );
  const transfer = await service.post(
    postedDraft({
      operationTypeId: 'issue-to-unit',
      basisDocumentIds: ['transfer-document'],
      source: { locationId: 'warehouse', personId: null },
      destination: { locationId: 'unit-a', personId: 'person-a' },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 4000, servedSince: null }],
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
  it('does not touch balances when the operation is a draft', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);

    const result = await service.post({
      operationTypeId: 'receipt-external',
      state: 'DRAFT',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
    });

    expect(result.ok).toBe(true);
    expect(readAllBalances(context)).toEqual([]);
  });

  it('rejects a posted operation whose type requires a basis document', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);

    const result = await service.post({
      operationTypeId: 'receipt-external',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
    });

    expect(result.ok === false && result.error.code).toBe('BASIS_DOCUMENT_REQUIRED');
  });

  it('rejects an unknown operation type', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);

    const result = await service.post({
      operationTypeId: 'no-such-type',
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      basisDocumentIds: [],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
    });

    expect(result.ok === false && result.error.code).toBe('OPERATION_TYPE_NOT_FOUND');
  });

  it('enforces persisted basis-document requirements only when posting', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);

    const draft = await service.post(
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
      }),
    );
    expect(draft).toMatchObject({ ok: true, value: { state: 'DRAFT' } });
    if (!draft.ok) {
      throw new Error('Draft fixture could not be created');
    }

    const rejectedPost = await service.update(
      draft.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
      }),
    );
    expect(rejectedPost).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED' },
    });
    expect(readAllBalances(context)).toEqual([]);
    expect(
      context.sqlite.prepare('SELECT state FROM operations WHERE id = ?').get(draft.value.id),
    ).toEqual({ state: 'DRAFT' });

    context.sqlite
      .prepare(
        `UPDATE operation_type_document_types
         SET is_required = 0
         WHERE operation_type_id = 'receipt-external'`,
      )
      .run();
    expect(
      await service.update(
        draft.value.id,
        postedDraft({
          operationTypeId: 'receipt-external',
          basisDocumentIds: [],
          source: null,
          destination: { locationId: 'warehouse', personId: null },
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
        }),
      ),
    ).toMatchObject({ ok: true, value: { state: 'POSTED', basisDocumentIds: [] } });
  });

  it('refuses to post against a document type outside the allowlist', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id)
         VALUES ('expense-invoice-doc', 'expense-invoice', 'EI-1', '2026-08-13', 'drafted')`,
      )
      .run();
    const service = createOperationService(context);

    const posted = await service.post(
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['expense-invoice-doc'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(posted).toMatchObject({
      ok: false,
      error: {
        code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
        documentTypeId: 'expense-invoice',
      },
    });
  });

  it('refuses to post against a document that does not cause movement', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id)
         VALUES ('request-doc', 'request', 'RQ-1', '2026-08-13', 'drafted')`,
      )
      .run();
    context.sqlite
      .prepare(
        `INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
         VALUES ('write-off', 'request')`,
      )
      .run();
    const service = createOperationService(context);

    const posted = await service.post(
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['request-doc'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(posted).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_TYPE_DOES_NOT_CAUSE_MOVEMENT', documentTypeId: 'request' },
    });
  });

  it('posts against an allowed document type', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id)
         VALUES ('write-off-act-doc', 'write-off-act', 'WA-1', '2026-08-13', 'drafted')`,
      )
      .run();
    const service = createOperationService(context);
    const receipt = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 5000, servedSince: null }],
      }),
    );
    expect(receipt).toMatchObject({ ok: true });

    const posted = await service.post(
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['writeoff-document', 'write-off-act-doc'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(posted.ok).toBe(true);
  });

  it('does not check the basis document for a draft', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, number, document_date, status_id)
         VALUES ('expense-invoice-doc', 'expense-invoice', 'EI-1', '2026-08-13', 'drafted')`,
      )
      .run();
    const service = createOperationService(context);

    const saved = await service.post(
      draftOperation({
        operationTypeId: 'write-off',
        basisDocumentIds: ['expense-invoice-doc'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(saved.ok).toBe(true);
  });

  it('does not invalidate historical document-free journal replay after policy changes', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `UPDATE operation_type_document_types
         SET is_required = 0
         WHERE operation_type_id = 'receipt-external'`,
      )
      .run();
    const service = createOperationService(context);
    expect(
      await service.post(
        postedDraft({
          operationTypeId: 'receipt-external',
          basisDocumentIds: [],
          source: null,
          destination: { locationId: 'warehouse', personId: null },
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
        }),
      ),
    ).toMatchObject({ ok: true });
    context.sqlite
      .prepare(
        `UPDATE operation_type_document_types
         SET is_required = 1
         WHERE operation_type_id = 'receipt-external'`,
      )
      .run();

    expect(
      await createOperationCommands(createOperationFixture(context.sqlite)).rebuildBalances(),
    ).toMatchObject({ ok: true, value: { wasConsistent: true } });
  });

  it('posts receipt, transfer, and write-off with correct balances and document-linked ledger rows', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);

    const receipt = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    const transfer = await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 4000, servedSince: null }],
      }),
    );
    const writeoff = await service.post(
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['writeoff-document'],
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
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
        quantity: 3000,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 6000,
      },
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT SUM(quantity_milli) AS quantity
           FROM balances
           WHERE inventory_item_id = 'inventory-a'`,
        )
        .get(),
    ).toEqual({ quantity: 9000 });
    expect(
      context.sqlite
        .prepare(
          `SELECT operations.operation_type_id AS operationTypeId,
                  (SELECT document_id FROM operation_basis_documents WHERE operation_id = operations.id) AS documentId
           FROM operation_lines
           JOIN operations ON operations.id = operation_lines.operation_id
           ORDER BY operations.operation_type_id`,
        )
        .all(),
    ).toEqual([
      { operationTypeId: 'issue-to-unit', documentId: 'transfer-document' },
      { operationTypeId: 'receipt-external', documentId: 'receipt-document' },
      { operationTypeId: 'write-off', documentId: 'writeoff-document' },
    ]);
  });

  it('rolls back every line when one transfer line exceeds its balance', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite.exec(`
      INSERT INTO balances
        (inventory_item_id, location_id, responsible_person_id, quantity_milli)
      VALUES
        ('inventory-a', 'warehouse', NULL, 10000),
        ('inventory-b', 'warehouse', NULL, 5000);
    `);
    const before = readAllBalances(context);
    const service = createOperationService(context);

    const result = await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [
          { inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null },
          { inventoryItemId: 'inventory-b', quantityMilli: 999000, servedSince: null },
        ],
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INSUFFICIENT_BALANCE' },
    });
    expect(readAllBalances(context)).toEqual(before);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 0,
    });
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operation_lines').get()).toEqual({
      count: 0,
    });
  });

  it('rejects a cumulative balance above the safe-integer boundary before writing', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite
      .prepare(
        `INSERT INTO balances (
          inventory_item_id, location_id, responsible_person_id, quantity_milli
        ) VALUES (?, ?, NULL, ?)`,
      )
      .run('inventory-a', 'warehouse', Number.MAX_SAFE_INTEGER);
    const beforeBalances = readAllBalances(context);

    const result = await createOperationService(context).post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'BALANCE_QUANTITY_OUT_OF_RANGE' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 0,
    });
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
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 6000, servedSince: null }],
      }),
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        id: transferId,
        createdAt: '2099-01-01T00:00:00.000Z',
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 6000, servedSince: null }],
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
        quantity: 6000,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 4000,
      },
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT inventory_item_id AS inventoryItemId, quantity_milli AS quantity
           FROM operation_lines
           WHERE operation_id = ?`,
        )
        .all(transferId),
    ).toEqual([{ inventoryItemId: 'inventory-a', quantity: 6000 }]);
  });

  it('edits, posts, returns, and re-posts a draft without duplicating balance effects', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const created = await service.post(
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 5000, servedSince: null }],
      }),
    );
    if (!created.ok) {
      throw new Error('Draft fixture could not be created');
    }
    expect(readAllBalances(context)).toEqual([]);

    const edited = await service.update(
      created.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        note: 'Уточнена чернетка',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 6000, servedSince: null }],
      }),
    );
    expect(edited).toMatchObject({
      ok: true,
      value: {
        id: created.value.id,
        state: 'DRAFT',
        note: 'Уточнена чернетка',
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 6000, servedSince: null }],
      },
    });
    expect(readAllBalances(context)).toEqual([]);

    const posted = await service.update(
      created.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 6000, servedSince: null }],
      }),
    );
    expect(posted).toMatchObject({ ok: true, value: { state: 'POSTED' } });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 6000,
      },
    ]);

    const returnedToDraft = await service.update(
      created.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 4000, servedSince: null }],
      }),
    );
    expect(returnedToDraft).toMatchObject({
      ok: true,
      value: { state: 'DRAFT' },
    });
    expect(readAllBalances(context)).toEqual([]);

    const reposted = await service.update(
      created.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 4000, servedSince: null }],
      }),
    );
    expect(reposted).toMatchObject({ ok: true, value: { state: 'POSTED' } });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 4000,
      },
    ]);
    expect(
      await createOperationCommands(createOperationFixture(context.sqlite)).rebuildBalances(),
    ).toMatchObject({ ok: true, value: { wasConsistent: true } });
  });

  it('posts an earlier-created draft in its actual posting order', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const earlierDraft = await service.post(
      draftOperation({
        operationTypeId: 'write-off',
        basisDocumentIds: ['writeoff-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );
    await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    if (!earlierDraft.ok) {
      throw new Error('Draft fixture could not be created');
    }
    const result = await service.update(
      earlierDraft.value.id,
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['writeoff-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );

    expect(result).toMatchObject({ ok: true, value: { state: 'POSTED' } });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 9000,
      },
    ]);
    expect(
      context.sqlite
        .prepare('SELECT state, posted_at AS postedAt FROM operations WHERE id = ?')
        .get(earlierDraft.value.id),
    ).toEqual({ state: 'POSTED', postedAt: expect.any(String) });
    expect(
      await createOperationCommands(createOperationFixture(context.sqlite)).rebuildBalances(),
    ).toMatchObject({ ok: true, value: { wasConsistent: true } });
  });

  it('orders a new posted operation after a re-post under a fixed clock', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const repository = createOperationFixture(context.sqlite, {
      createId: () => `posting-order-id-${nextId++}`,
      now: () => '2026-08-13T10:00:00.000Z',
    });
    const service = createOperationCommands(repository, operationClock);
    const receiptDraft = postedDraft({
      operationTypeId: 'receipt-external',
      basisDocumentIds: ['receipt-document'],
      source: null,
      destination: { locationId: 'warehouse', personId: null },
      lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
    });
    const receipt = await service.post(receiptDraft);
    if (!receipt.ok) {
      throw new Error('Receipt fixture could not be posted');
    }
    expect(
      await service.update(receipt.value.id, {
        ...receiptDraft,
        state: 'DRAFT',
      }),
    ).toMatchObject({ ok: true });
    expect(await service.update(receipt.value.id, receiptDraft)).toMatchObject({ ok: true });
    expect(
      await service.post(
        postedDraft({
          operationTypeId: 'write-off',
          basisDocumentIds: ['writeoff-document'],
          source: { locationId: 'warehouse', personId: null },
          destination: null,
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
        }),
      ),
    ).toMatchObject({ ok: true });

    expect(await createOperationCommands(repository).rebuildBalances()).toMatchObject({
      ok: true,
      value: { wasConsistent: true },
    });
  });

  it('deletes drafts ordinarily while keeping posted deletion as a separate command', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const draft = await service.post(
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
      }),
    );
    const posted = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 5000, servedSince: null }],
      }),
    );
    if (!draft.ok || !posted.ok) {
      throw new Error('Operation fixtures could not be created');
    }

    expect(await service.deletePosted(draft.value.id)).toMatchObject({
      ok: false,
      error: { code: 'OPERATION_NOT_POSTED' },
    });
    expect(await service.deleteDraft(posted.value.id)).toMatchObject({
      ok: false,
      error: { code: 'OPERATION_NOT_DRAFT' },
    });
    expect(await service.deleteDraft(draft.value.id)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operations WHERE id = ?')
        .get(draft.value.id),
    ).toEqual({ count: 0 });
    expect(
      context.sqlite
        .prepare('SELECT COUNT(*) AS count FROM operation_lines WHERE operation_id = ?')
        .get(draft.value.id),
    ).toEqual({ count: 0 });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 5000,
      },
    ]);
  });

  it('advances updatedAt when an edit occurs within the creation clock tick', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const repository = createOperationFixture(context.sqlite, {
      createId: () => `operation-test-id-${nextId++}`,
      now: () => '2026-08-13T10:00:00.000Z',
    });
    const service = createOperationCommands(repository, operationClock);
    const posted = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    if (!posted.ok) {
      throw new Error('Operation fixture could not be posted');
    }

    const updated = await service.update(
      posted.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 8000, servedSince: null }],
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

  it('marks a posted operation as edited while leaving drafts unmarked', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const repository = createOperationFixture(context.sqlite, {
      createId: () => `edited-marker-id-${nextId++}`,
      now: () => '2026-08-13T10:00:00.000Z',
    });
    const service = createOperationCommands(repository, operationClock);
    const posted = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    if (!posted.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    expect(posted.value.editedAt).toBeNull();

    const edited = await service.update(
      posted.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 8000, servedSince: null }],
      }),
    );

    expect(edited.ok && edited.value.editedAt).toBe('2026-08-13T10:00:00.001Z');
    expect(
      context.sqlite
        .prepare('SELECT edited_at AS editedAt FROM operations WHERE id = ?')
        .get(posted.value.id),
    ).toEqual({ editedAt: '2026-08-13T10:00:00.001Z' });
  });

  it('rolls back an edit whose replacement would overdraw the restored source balance', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const { transferId } = await postReceiptAndTransfer(context);
    const beforeBalances = readAllBalances(context);
    const beforeOperation = context.sqlite
      .prepare(
        `SELECT operation_type_id AS operationTypeId,
                (SELECT document_id FROM operation_basis_documents WHERE operation_id = operations.id) AS documentId, updated_at AS updatedAt
         FROM operations WHERE id = ?`,
      )
      .get(transferId);
    const beforeLines = context.sqlite
      .prepare(
        `SELECT inventory_item_id AS inventoryItemId, quantity_milli AS quantity
         FROM operation_lines WHERE operation_id = ?`,
      )
      .all(transferId);

    const result = await createOperationService(context).update(
      transferId,
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['writeoff-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 11000, servedSince: null }],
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
          `SELECT operation_type_id AS operationTypeId,
                  (SELECT document_id FROM operation_basis_documents WHERE operation_id = operations.id) AS documentId, updated_at AS updatedAt
           FROM operations WHERE id = ?`,
        )
        .get(transferId),
    ).toEqual(beforeOperation);
    expect(
      context.sqlite
        .prepare(
          `SELECT inventory_item_id AS inventoryItemId, quantity_milli AS quantity
           FROM operation_lines WHERE operation_id = ?`,
        )
        .all(transferId),
    ).toEqual(beforeLines);
  });

  it('rolls back an edit that would invalidate later transfers after stock returned', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const receipt = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    if (!receipt.ok) {
      throw new Error('Operation fixture could not be posted');
    }
    const beforeBalances = readAllBalances(context);
    const beforeReceipt = context.sqlite
      .prepare(
        `SELECT operations.updated_at AS updatedAt,
                operation_lines.quantity_milli AS quantity
         FROM operations
         JOIN operation_lines ON operation_lines.operation_id = operations.id
         WHERE operations.id = ?`,
      )
      .get(receipt.value.id);

    const result = await service.update(
      receipt.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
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
          `SELECT operations.updated_at AS updatedAt,
                  operation_lines.quantity_milli AS quantity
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
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 2,
    });

    expect(await service.deletePosted(transferId)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 10000,
      },
    ]);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 1,
    });
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operation_lines').get()).toEqual({
      count: 1,
    });
  });

  it('rejects deleting an upstream receipt when later transfers returned its stock', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const receipt = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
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
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 3,
    });
  });

  it('advances affected balance timestamps when deleting under a fixed clock', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    let nextId = 1;
    const service = createOperationCommands(
      createOperationFixture(context.sqlite, {
        createId: () => `delete-timestamp-id-${nextId++}`,
        now: () => '2026-08-13T10:00:00.000Z',
      }),
      operationClock,
    );
    await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    const transfer = await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: { locationId: 'warehouse', personId: null },
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 4000, servedSince: null }],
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
    await service.post(
      postedDraft({
        operationTypeId: 'write-off',
        basisDocumentIds: ['writeoff-document'],
        source: { locationId: 'unit-a', personId: 'person-a' },
        destination: null,
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    );
    context.sqlite.exec(`
      UPDATE balances
      SET quantity_milli = 999000
      WHERE inventory_item_id = 'inventory-a' AND location_id = 'warehouse';
      DELETE FROM balances
      WHERE inventory_item_id = 'inventory-a' AND location_id = 'unit-a';
    `);
    const rebuildFixture = createOperationFixture(context.sqlite);

    expect(await createOperationCommands(rebuildFixture).rebuildBalances()).toEqual({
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
        quantity: 3000,
      },
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 6000,
      },
    ]);
    expect(await createOperationCommands(rebuildFixture).rebuildBalances()).toEqual({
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
    await createOperationService(context).post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
      }),
    );
    context.sqlite.exec(`
      INSERT INTO operations (
        id, operation_type_id, state, operation_date,
        source_location_id, posted_at, created_at, updated_at
      ) VALUES (
        'earlier-writeoff', 'write-off', 'POSTED', '2025-01-01',
        'warehouse',
        '2025-01-01T00:00:00.000Z',
        '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z'
      );
      INSERT INTO operation_lines (
        id, operation_id, inventory_item_id, quantity_milli, created_at
      ) VALUES (
        'earlier-writeoff-line', 'earlier-writeoff', 'inventory-a', 1000,
        '2025-01-01T00:00:00.000Z'
      );
    `);
    const before = readAllBalances(context);

    const result = await createOperationCommands(
      createOperationFixture(context.sqlite),
    ).rebuildBalances();

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL' },
    });
    expect(readAllBalances(context)).toEqual(before);
  });

  it('does not report consistency or replace balances when a stored line exceeds the domain quantity range', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    context.sqlite.exec(`
      INSERT INTO operations (
        id, operation_type_id, state, operation_date,
        destination_location_id, posted_at, created_at, updated_at
      ) VALUES
        (
          'safe-limit-receipt', 'receipt-external', 'POSTED', '2026-08-12',
          'warehouse',
          '2026-08-12T00:00:00.000Z',
          '2026-08-12T00:00:00.000Z', '2026-08-12T00:00:00.000Z'
        ),
        (
          'overflow-receipt', 'receipt-external', 'POSTED', '2026-08-13',
          'warehouse',
          '2026-08-13T00:00:00.000Z',
          '2026-08-13T00:00:00.000Z', '2026-08-13T00:00:00.000Z'
        );
      INSERT INTO operation_lines (
        id, operation_id, inventory_item_id, quantity_milli, created_at
      ) VALUES
        (
          'safe-limit-line', 'safe-limit-receipt', 'inventory-a',
          ${Number.MAX_SAFE_INTEGER}, '2026-08-12T00:00:00.000Z'
        ),
        (
          'overflow-line', 'overflow-receipt', 'inventory-a', 1,
          '2026-08-13T00:00:00.000Z'
        );
      INSERT INTO balances (
        inventory_item_id, location_id, responsible_person_id, quantity_milli
      ) VALUES ('inventory-a', 'warehouse', NULL, 7000);
    `);
    const beforeBalances = readAllBalances(context);

    const result = await createOperationCommands(
      createOperationFixture(context.sqlite),
    ).rebuildBalances();

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL' },
    });
    expect(readAllBalances(context)).toEqual(beforeBalances);
  });

  it('returns a typed reference failure without inserting journal rows', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);

    const result = await createOperationService(context).post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'missing-inventory', quantityMilli: 1000, servedSince: null }],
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
    expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
      count: 0,
    });
  });

  it.each([
    {
      referenceType: 'INVENTORY_ITEM',
      message: 'Картку майна заархівовано',
      deactivate: "UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-a'",
      draft: postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    },
    {
      referenceType: 'LOCATION',
      message: 'Місце зберігання деактивовано',
      deactivate: "UPDATE locations SET is_active = 0 WHERE id = 'warehouse'",
      draft: postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    },
    {
      referenceType: 'RESPONSIBLE_PERSON',
      message: 'Відповідальну особу деактивовано',
      deactivate: "UPDATE responsible_people SET is_active = 0 WHERE id = 'person-a'",
      draft: postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
      }),
    },
  ])(
    'rejects a newly selected inactive $referenceType',
    async ({ referenceType, message, deactivate, draft }) => {
      const context = openTestDatabase();
      seedAccountingReferences(context);
      context.sqlite.exec(deactivate);

      const result = await createOperationService(context).post(draft);

      // Catches a production change that leaves the user reading "Пов'язаний запис деактивовано"
      // with no way to tell which field fixes it: PublicError carries {code, message} only, so the
      // message is the only place that can name the catalog (§9).
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'REFERENCE_INACTIVE', referenceType, message },
      });
      expect(readAllBalances(context)).toEqual([]);
      expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
        count: 0,
      });
    },
  );

  it('retains unchanged deactivated draft references but rejects an inactive replacement', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const draft = await service.post(
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
      }),
    );
    if (!draft.ok) {
      throw new Error('Draft fixture could not be created');
    }
    context.sqlite.exec(`
      UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-a';
      UPDATE locations SET is_active = 0 WHERE id = 'unit-a';
      UPDATE responsible_people SET is_active = 0 WHERE id = 'person-a';
    `);

    const retained = await service.update(
      draft.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        note: 'Збережено після архівації',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
      }),
    );
    expect(retained).toMatchObject({ ok: true, value: { state: 'DRAFT' } });

    const changedLocationWithRetainedPerson = await service.update(
      draft.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
      }),
    );
    expect(changedLocationWithRetainedPerson).toMatchObject({
      ok: true,
      value: {
        destination: { locationId: 'warehouse', personId: 'person-a' },
      },
    });

    const changedPersonWithRetainedLocation = await service.update(
      draft.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
      }),
    );
    expect(changedPersonWithRetainedLocation).toMatchObject({
      ok: true,
      value: {
        destination: { locationId: 'warehouse', personId: null },
      },
    });

    context.sqlite.prepare("UPDATE locations SET is_active = 0 WHERE id = 'warehouse'").run();
    const changed = await service.update(
      draft.value.id,
      draftOperation({
        operationTypeId: 'receipt-external',
        basisDocumentIds: [],
        source: null,
        destination: { locationId: 'unit-a', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
      }),
    );
    expect(changed).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_INACTIVE', referenceType: 'LOCATION' },
    });
    expect(
      context.sqlite
        .prepare(
          `SELECT destination_location_id AS locationId,
                  destination_person_id AS personId
           FROM operations WHERE id = ?`,
        )
        .get(draft.value.id),
    ).toEqual({ locationId: 'warehouse', personId: null });

    expect(
      await service.update(
        draft.value.id,
        postedDraft({
          operationTypeId: 'receipt-external',
          basisDocumentIds: ['receipt-document'],
          source: null,
          destination: { locationId: 'warehouse', personId: null },
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 3000, servedSince: null }],
        }),
      ),
    ).toMatchObject({ ok: true, value: { state: 'POSTED' } });
    expect(readAllBalances(context)).toEqual([
      {
        inventoryItemId: 'inventory-a',
        locationId: 'warehouse',
        personId: null,
        quantity: 3000,
      },
    ]);
  });

  it('allows historical rebuild, a basis change, and posted deletion after reference deactivation', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    const posted = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'unit-a', personId: 'person-a' },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
      }),
    );
    if (!posted.ok) {
      throw new Error('Posted fixture could not be created');
    }
    context.sqlite.exec(`
      UPDATE inventory_items SET is_active = 0 WHERE id = 'inventory-a';
      UPDATE locations SET is_active = 0 WHERE id = 'unit-a';
      UPDATE responsible_people SET is_active = 0 WHERE id = 'person-a';
    `);

    expect(
      await service.update(
        posted.value.id,
        postedDraft({
          operationTypeId: 'receipt-external',
          basisDocumentIds: ['transfer-document'],
          source: null,
          destination: { locationId: 'unit-a', personId: 'person-a' },
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2000, servedSince: null }],
        }),
      ),
    ).toMatchObject({
      ok: true,
    });
    expect(
      await createOperationCommands(createOperationFixture(context.sqlite)).rebuildBalances(),
    ).toMatchObject({ ok: true, value: { wasConsistent: true } });
    expect(await service.deletePosted(posted.value.id)).toEqual({
      ok: true,
      value: undefined,
    });
  });

  it('translates unexpected SQLite failures without leaking infrastructure details', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    const service = createOperationService(context);
    context.close();

    const result = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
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
    const repository = createOperationFixture(context.sqlite);
    const service = createOperationCommands(repository, operationClock);

    const posted = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        operationDate: '2024-02-29',
        note: 'Отримано за річною заявкою',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 10000, servedSince: null }],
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
    const journal = new SqliteOperationJournal({ createId: () => 'unused' });
    expect(journal.find(context.sqlite, posted.value.id)).toMatchObject({
      operationDate: '2024-02-29',
      note: 'Отримано за річною заявкою',
    });

    const updated = await service.update(
      posted.value.id,
      postedDraft({
        operationTypeId: 'receipt-external',
        operationDate: '2026-12-31',
        note: null,
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: { locationId: 'warehouse', personId: null },
        lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 8000, servedSince: null }],
      }),
    );

    expect(updated).toMatchObject({
      ok: true,
      value: { operationDate: '2026-12-31', note: null },
    });
    expect(await createOperationCommands(repository).rebuildBalances()).toMatchObject({
      ok: true,
    });
    expect(journal.find(context.sqlite, posted.value.id)).toMatchObject({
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

  it.each(['2026-02-29', '2024-02-30', '2026-2-03', '0000-01-01', '2026-01-01T00:00:00.000Z'])(
    'rejects invalid operation date %j without writing',
    async (operationDate) => {
      const context = openTestDatabase();
      seedAccountingReferences(context);

      const result = await createOperationService(context).post(
        postedDraft({
          operationTypeId: 'receipt-external',
          operationDate,
          note: null,
          basisDocumentIds: ['receipt-document'],
          source: null,
          destination: { locationId: 'warehouse', personId: null },
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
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
      expect(context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get()).toEqual({
        count: 0,
      });
    },
  );
});

describe('service shares', () => {
  const holder = { locationId: 'warehouse', personId: 'person-a' };

  function seedServiceTypes(context: DatabaseContext): void {
    context.sqlite.exec(`
      INSERT INTO operation_types (id, name, primitive)
      VALUES
        ('commission', 'Введення в експлуатацію', 'COMMISSION'),
        ('decommission', 'Повернення на зберігання', 'DECOMMISSION');

      INSERT INTO responsible_people (id, name)
      VALUES ('person-b', 'Іван Мороз');
    `);
  }

  const otherHolder = { locationId: 'warehouse', personId: 'person-b' };

  type ShareRow = {
    personId: string | null;
    servedSince: string | null;
    quantity: number;
  };

  function readShares(context: DatabaseContext): ShareRow[] {
    return context.sqlite
      .prepare(
        `SELECT
           responsible_person_id AS personId,
           served_since AS servedSince,
           quantity_milli AS quantity
         FROM balances
         ORDER BY responsible_person_id, served_since`,
      )
      .all() as ShareRow[];
  }

  async function postCommission(
    service: OperationCommands<BetterSqlite3.Database>,
    operationDate: string,
    quantityMilli = 10000,
  ): Promise<string> {
    const draft = commissionDraft(operationDate);
    const posted = await service.post({
      ...draft,
      lines: [{ ...draft.lines[0], quantityMilli }],
    });
    if (!posted.ok) {
      throw new Error(`Commission fixture refused: ${posted.error.code}`);
    }
    return posted.value.id;
  }

  async function postLaunchedMovement(
    service: OperationCommands<BetterSqlite3.Database>,
    movement: {
      operationTypeId: string;
      servedSince: string;
      quantityMilli: number;
      destination?: typeof holder;
    },
  ) {
    return service.post(
      postedDraft({
        operationTypeId: movement.operationTypeId,
        basisDocumentIds: movement.operationTypeId === 'issue-to-unit' ? ['transfer-document'] : [],
        source: holder,
        destination: movement.destination ?? holder,
        lines: [
          {
            inventoryItemId: 'inventory-a',
            quantityMilli: movement.quantityMilli,
            servedSince: movement.servedSince,
          },
        ],
      }),
    );
  }

  async function openStoredShare(): Promise<{
    context: DatabaseContext;
    service: OperationCommands<BetterSqlite3.Database>;
  }> {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    seedServiceTypes(context);
    const service = createOperationService(context);
    await storeShare(service);
    return { context, service };
  }

  function commissionDraft(
    operationDate: string,
    state: OperationDraft['state'] = 'POSTED',
  ): OperationDraft {
    return {
      operationTypeId: 'commission',
      state,
      operationDate,
      note: null,
      basisDocumentIds: [],
      source: holder,
      destination: holder,
      lines: [
        {
          inventoryItemId: 'inventory-a',
          quantityMilli: 10000,
          servedSince: null,
        },
      ],
    };
  }

  async function storeShare(service: OperationCommands<BetterSqlite3.Database>): Promise<void> {
    const receipt = await service.post(
      postedDraft({
        operationTypeId: 'receipt-external',
        basisDocumentIds: ['receipt-document'],
        source: null,
        destination: holder,
        lines: [
          {
            inventoryItemId: 'inventory-a',
            quantityMilli: 20000,
            servedSince: null,
          },
        ],
      }),
    );
    expect(receipt.ok).toBe(true);
  }

  it('refuses posting a commission dated after today', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    seedServiceTypes(context);
    const service = createOperationService(context, {
      createId: randomUUID,
      today: () => '2026-08-13',
    });
    await storeShare(service);

    const refused = await service.post(commissionDraft('2026-08-14'));
    const draft = await service.post(commissionDraft('2026-08-14', 'DRAFT'));
    const accepted = await service.post(commissionDraft('2026-08-13'));

    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: 'SERVICE_DATE_IN_FUTURE',
        message: 'Дата введення в експлуатацію не може бути пізніше сьогодні',
        operationTypeId: 'commission',
      },
    });
    expect(draft.ok).toBe(true);
    expect(accepted.ok).toBe(true);
    expect(
      context.sqlite
        .prepare(
          `SELECT state, operation_date AS operationDate
           FROM operations
           WHERE operation_type_id = 'commission'
           ORDER BY operation_date`,
        )
        .all(),
    ).toEqual([
      { state: 'POSTED', operationDate: '2026-08-13' },
      { state: 'DRAFT', operationDate: '2026-08-14' },
    ]);
  });

  it('posts a commission under the id it was given', async () => {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    seedServiceTypes(context);
    const ids = ['receipt-id', 'commission-id'];
    const service = createOperationService(context, {
      createId: () => (ids.shift() ?? randomUUID()) as ReturnType<typeof randomUUID>,
      today: () => '2026-08-13',
    });
    await storeShare(service);

    const commission = await service.post(commissionDraft('2026-08-13'));

    expect(commission).toMatchObject({ ok: true, value: { id: 'commission-id' } });
    expect(
      context.sqlite
        .prepare(
          `SELECT quantity_milli AS quantity
           FROM balances
           WHERE served_since = '2026-08-13'`,
        )
        .all(),
    ).toEqual([{ quantity: 10000 }]);
  });

  it('commissions part of a stored share', async () => {
    const { context, service } = await openStoredShare();

    await postCommission(service, '2026-08-01');

    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 10000 },
      { personId: 'person-a', servedSince: '2026-08-01', quantity: 10000 },
    ]);
  });

  it('keeps commissions with different dates apart', async () => {
    const { context, service } = await openStoredShare();

    const first = await postCommission(service, '2026-08-01');
    const second = await postCommission(service, '2026-08-05');

    expect(first).not.toBe(second);
    expect(readShares(context).filter((share) => share.servedSince !== null)).toEqual(
      [
        { personId: 'person-a', servedSince: '2026-08-01', quantity: 10000 },
        { personId: 'person-a', servedSince: '2026-08-05', quantity: 10000 },
      ].sort((left, right) => left.servedSince.localeCompare(right.servedSince)),
    );
  });

  it('transfers a share with its service date', async () => {
    const { context, service } = await openStoredShare();
    await postCommission(service, '2026-08-01');

    const transfer = await postLaunchedMovement(service, {
      operationTypeId: 'issue-to-unit',
      servedSince: '2026-08-01',
      quantityMilli: 3000,
      destination: otherHolder,
    });

    expect(transfer.ok).toBe(true);
    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 10000 },
      { personId: 'person-a', servedSince: '2026-08-01', quantity: 7000 },
      { personId: 'person-b', servedSince: '2026-08-01', quantity: 3000 },
    ]);
  });

  it('decommissions a launched share', async () => {
    const { context, service } = await openStoredShare();
    await postCommission(service, '2026-08-01');

    const decommission = await postLaunchedMovement(service, {
      operationTypeId: 'decommission',
      servedSince: '2026-08-01',
      quantityMilli: 7000,
    });

    expect(decommission.ok).toBe(true);
    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 17000 },
      { personId: 'person-a', servedSince: '2026-08-01', quantity: 3000 },
    ]);
  });

  it('refuses commissioning more than stored', async () => {
    const { context, service } = await openStoredShare();
    const before = readShares(context);
    const draft = commissionDraft('2026-08-01');

    const refused = await service.post({
      ...draft,
      lines: [{ ...draft.lines[0], quantityMilli: 30000 }],
    });

    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: 'INSUFFICIENT_BALANCE',
        inventoryItemId: 'inventory-a',
        servedSince: null,
        available: 20000,
        requested: 30000,
      },
    });
    expect(readShares(context)).toEqual(before);
  });

  it('keeps the projection consistent when a commission returns to draft', async () => {
    const { context, service } = await openStoredShare();
    const launch = await postCommission(service, '2026-08-01');
    expect(await service.update(launch, commissionDraft('2026-08-01', 'DRAFT'))).toMatchObject({
      ok: true,
    });
    expect(await checkFixtureBalances(createOperationFixture(context.sqlite))).toMatchObject({
      ok: true,
      value: { wasConsistent: true },
    });
    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 20000 },
    ]);
  });

  it('rebuild restores launched shares', async () => {
    const { context, service } = await openStoredShare();
    await postCommission(service, '2026-08-01');
    await postCommission(service, '2026-08-05', 4000);
    await postLaunchedMovement(service, {
      operationTypeId: 'issue-to-unit',
      servedSince: '2026-08-01',
      quantityMilli: 3000,
      destination: otherHolder,
    });
    await postLaunchedMovement(service, {
      operationTypeId: 'decommission',
      servedSince: '2026-08-01',
      quantityMilli: 2000,
    });
    const before = readShares(context);

    const rebuilt = await createOperationCommands(
      createOperationFixture(context.sqlite),
    ).rebuildBalances();

    expect(rebuilt).toMatchObject({
      ok: true,
      value: { wasConsistent: true, operationCount: 5 },
    });
    expect(readShares(context)).toEqual(before);
  });

  it('refuses deleting a commission that later lines rely on', async () => {
    const { context, service } = await openStoredShare();
    const launch = await postCommission(service, '2026-08-01');
    await postLaunchedMovement(service, {
      operationTypeId: 'issue-to-unit',
      servedSince: '2026-08-01',
      quantityMilli: 3000,
      destination: otherHolder,
    });
    const sharesBefore = readShares(context);
    const operationsBefore = context.sqlite
      .prepare('SELECT COUNT(*) AS total FROM operations')
      .get();

    const refused = await service.deletePosted(launch);

    expect(refused.ok).toBe(false);
    expect(refused).toMatchObject({
      error: { code: expect.stringMatching(/^(INSUFFICIENT_BALANCE|INCONSISTENT_JOURNAL)$/) },
    });
    expect(readShares(context)).toEqual(sharesBefore);
    expect(context.sqlite.prepare('SELECT COUNT(*) AS total FROM operations').get()).toEqual(
      operationsBefore,
    );
  });

  it('deletion that breaks later movement is atomic', async () => {
    const { context, service } = await openStoredShare();
    const launch = await postCommission(service, '2026-08-01');
    await postLaunchedMovement(service, {
      operationTypeId: 'decommission',
      servedSince: '2026-08-01',
      quantityMilli: 10000,
    });
    const before = journalSnapshot(context);

    const refused = await service.deletePosted(launch);

    expect(refused).toMatchObject({
      ok: false,
      error: { code: expect.stringMatching(/^(INSUFFICIENT_BALANCE|INCONSISTENT_JOURNAL)$/) },
    });
    expect(journalSnapshot(context)).toEqual(before);
  });

  it('deletes a commission nobody relies on together with its share', async () => {
    const { context, service } = await openStoredShare();
    const launch = await postCommission(service, '2026-08-01');

    const deleted = await service.deletePosted(launch);

    expect(deleted.ok).toBe(true);
    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 20000 },
    ]);
    expect(await checkFixtureBalances(createOperationFixture(context.sqlite))).toMatchObject({
      ok: true,
      value: { wasConsistent: true },
    });
  });

  async function openSameDateContributions() {
    const context = openTestDatabase();
    seedAccountingReferences(context);
    seedServiceTypes(context);
    const service = createOperationService(context, {
      createId: randomUUID,
      today: () => '2026-10-07',
    });
    expect(
      await service.post(
        postedDraft({
          operationTypeId: 'receipt-external',
          basisDocumentIds: ['receipt-document'],
          source: null,
          destination: holder,
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 2_351_000, servedSince: null }],
        }),
      ),
    ).toMatchObject({ ok: true });
    const ids: string[] = [];
    for (const quantity of [1_315_000, 40_000, 996_000]) {
      ids.push(await postCommission(service, '2026-09-28', quantity));
    }
    return { context, service, ids };
  }

  function journalSnapshot(context: DatabaseContext) {
    return {
      operations: context.sqlite.prepare('SELECT * FROM operations ORDER BY id').all(),
      lines: context.sqlite.prepare('SELECT * FROM operation_lines ORDER BY id').all(),
      balances: context.sqlite
        .prepare(
          'SELECT * FROM balances ORDER BY inventory_item_id, location_id, responsible_person_id, served_since',
        )
        .all(),
    };
  }

  it('merges same-date contributions and transfers into one positive share', async () => {
    const { context, service } = await openSameDateContributions();
    for (const quantity of [1_315_000, 40_000, 996_000]) {
      expect(
        await service.post(
          postedDraft({
            operationTypeId: 'issue-to-unit',
            basisDocumentIds: ['transfer-document'],
            source: holder,
            destination: otherHolder,
            lines: [
              {
                inventoryItemId: 'inventory-a',
                quantityMilli: quantity,
                servedSince: '2026-09-28',
              },
            ],
          }),
        ),
      ).toMatchObject({ ok: true });
    }
    const positiveShares = context.sqlite
      .prepare(
        `SELECT inventory_item_id AS inventoryItemId,
      location_id AS locationId, responsible_person_id AS personId,
      served_since AS servedSince, quantity_milli AS quantityMilli FROM balances WHERE quantity_milli > 0`,
      )
      .all() as {
      inventoryItemId: string;
      locationId: string;
      personId: string;
      servedSince: string;
      quantityMilli: number;
    }[];
    expect(positiveShares).toMatchObject([
      { inventoryItemId: 'inventory-a', locationId: 'warehouse', personId: 'person-b' },
    ]);
    expect(
      positiveShares.map(({ servedSince, quantityMilli }) => ({ servedSince, quantityMilli })),
    ).toEqual([{ servedSince: '2026-09-28', quantityMilli: 2_351_000 }]);
    expect(
      context.sqlite
        .prepare('SELECT DISTINCT service_operation_id AS legacyId FROM operation_lines')
        .all(),
    ).toEqual([{ legacyId: null }]);
  });

  it.each(['issue-to-unit', 'write-off', 'decommission'])(
    'can move more than individual contribution: %s',
    async (operationTypeId) => {
      const { context, service } = await openSameDateContributions();
      const movement = (quantityMilli: number) =>
        postedDraft({
          operationTypeId,
          basisDocumentIds:
            operationTypeId === 'issue-to-unit'
              ? ['transfer-document']
              : operationTypeId === 'write-off'
                ? ['writeoff-document']
                : [],
          source: holder,
          destination:
            operationTypeId === 'write-off'
              ? null
              : operationTypeId === 'decommission'
                ? holder
                : otherHolder,
          lines: [{ inventoryItemId: 'inventory-a', quantityMilli, servedSince: '2026-09-28' }],
        });
      const before = journalSnapshot(context);
      expect(await service.post(movement(2_351_001))).toMatchObject({
        ok: false,
        error: { code: 'INSUFFICIENT_BALANCE', available: 2_351_000, requested: 2_351_001 },
      });
      expect(journalSnapshot(context)).toEqual(before);
      const beforeValue = allocateLineValue({
        unitPriceMinor: 101,
        holders: [{ ...holder, quantityMilli: 2_351_000 }],
      });
      expect(beforeValue).toMatchObject({ ok: true, value: [{ valueMinor: 237451 }] });
      expect(await service.post(movement(2_000_000))).toMatchObject({ ok: true });
      expect(readShares(context)).toContainEqual({
        personId: 'person-a',
        servedSince: '2026-09-28',
        quantity: 351_000,
      });
      const afterValue = allocateLineValue({
        unitPriceMinor: 101,
        holders: readShares(context)
          .filter(({ quantity }) => quantity > 0)
          .map(({ personId, servedSince, quantity }) => ({
            locationId: 'warehouse',
            personId,
            servedSince,
            quantityMilli: quantity,
          })),
      });
      expect(afterValue.ok).toBe(true);
      if (!afterValue.ok) throw new Error(afterValue.error.code);
      expect(afterValue.value.every(({ valueMinor }) => Number.isSafeInteger(valueMinor))).toBe(
        true,
      );
      expect(afterValue.value.reduce((sum, { valueMinor }) => sum + valueMinor, 0)).toBe(
        operationTypeId === 'write-off' ? 35451 : 237451,
      );
    },
  );

  it('deleting one unreferenced commission preserves another same-date contribution', async () => {
    const { context, service, ids } = await openSameDateContributions();
    expect(await service.deletePosted(ids[0])).toMatchObject({ ok: true });
    expect(readShares(context)).toEqual([
      { personId: 'person-a', servedSince: null, quantity: 1_315_000 },
      { personId: 'person-a', servedSince: '2026-09-28', quantity: 1_036_000 },
    ]);
    expect(await checkFixtureBalances(createOperationFixture(context.sqlite))).toMatchObject({
      ok: true,
      value: { wasConsistent: true },
    });
  });

  it('legacy referenced commission cannot be deleted even with enough same-date balance', async () => {
    const { context, service, ids } = await openSameDateContributions();
    const movement = await service.post(
      postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: holder,
        destination: otherHolder,
        lines: [
          { inventoryItemId: 'inventory-a', quantityMilli: 1_000, servedSince: '2026-09-28' },
        ],
      }),
    );
    if (!movement.ok) throw new Error(movement.error.code);
    context.sqlite
      .prepare('UPDATE operation_lines SET service_operation_id = ? WHERE operation_id = ?')
      .run(ids[0], movement.value.id);
    const before = journalSnapshot(context);
    expect(await service.deletePosted(ids[0])).toMatchObject({
      ok: false,
      error: { code: 'INCONSISTENT_JOURNAL', operationId: ids[0] },
    });
    expect(journalSnapshot(context)).toEqual(before);
  });

  it('editing movement replays affected date shares and incremental balances equal full rebuild twice', async () => {
    const { context, service } = await openSameDateContributions();
    const draft = postedDraft({
      operationTypeId: 'issue-to-unit',
      basisDocumentIds: ['transfer-document'],
      source: holder,
      destination: otherHolder,
      lines: [
        { inventoryItemId: 'inventory-a', quantityMilli: 2_000_000, servedSince: '2026-09-28' },
      ],
    });
    const moved = await service.post(draft);
    if (!moved.ok) throw new Error(moved.error.code);
    expect(
      await service.update(moved.value.id, {
        ...draft,
        lines: [{ ...draft.lines[0], quantityMilli: 1_500_000 }],
      }),
    ).toMatchObject({ ok: true });
    expect(readShares(context).filter(({ quantity }) => quantity > 0)).toEqual([
      { personId: 'person-a', servedSince: '2026-09-28', quantity: 851_000 },
      { personId: 'person-b', servedSince: '2026-09-28', quantity: 1_500_000 },
    ]);
    const before = readShares(context);
    const repository = createOperationFixture(context.sqlite);
    for (let pass = 0; pass < 2; pass += 1) {
      expect(await createOperationCommands(repository).rebuildBalances()).toMatchObject({
        ok: true,
        value: { wasConsistent: true },
      });
      expect(readShares(context)).toEqual(before);
    }
  });

  it.each(['edit', 'delete'])(
    'can %s a converted movement with duplicate same-date historical rows',
    async (action) => {
      const { context, service, ids } = await openSameDateContributions();
      const draft = postedDraft({
        operationTypeId: 'issue-to-unit',
        basisDocumentIds: ['transfer-document'],
        source: holder,
        destination: otherHolder,
        lines: [
          { inventoryItemId: 'inventory-a', quantityMilli: 2_000_000, servedSince: '2026-09-28' },
        ],
      });
      const moved = await service.post(draft);
      if (!moved.ok) throw new Error(moved.error.code);
      context.sqlite
        .prepare(
          'UPDATE operation_lines SET quantity_milli = 1_000_000, service_operation_id = ? WHERE operation_id = ?',
        )
        .run(ids[0], moved.value.id);
      context.sqlite
        .prepare(
          `INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli, served_since, service_operation_id)
      VALUES (?, ?, 'inventory-a', 1_000_000, '2026-09-28', ?)`,
        )
        .run(randomUUID(), moved.value.id, ids[2]);
      const repository = createOperationFixture(context.sqlite);
      expect(await checkFixtureBalances(repository)).toMatchObject({
        ok: true,
        value: { wasConsistent: true },
      });
      const result =
        action === 'edit'
          ? await service.update(moved.value.id, {
              ...draft,
              lines: [{ ...draft.lines[0], quantityMilli: 1_500_000 }],
            })
          : await service.deletePosted(moved.value.id);
      expect(result).toMatchObject({ ok: true });
      expect(readShares(context).filter(({ quantity }) => quantity > 0)).toEqual(
        action === 'edit'
          ? [
              { personId: 'person-a', servedSince: '2026-09-28', quantity: 851_000 },
              { personId: 'person-b', servedSince: '2026-09-28', quantity: 1_500_000 },
            ]
          : [{ personId: 'person-a', servedSince: '2026-09-28', quantity: 2_351_000 }],
      );
      expect(await createOperationCommands(repository).rebuildBalances()).toMatchObject({
        ok: true,
        value: { wasConsistent: true },
      });
    },
  );
});
