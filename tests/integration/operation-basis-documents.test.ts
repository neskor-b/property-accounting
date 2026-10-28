import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { OperationDraft } from '../../src/domain/operations/operations';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteDocumentTypeWriter } from '../../src/infrastructure/database/document-types/sqlite-document-type-writer';
import { SqliteHomeReader } from '../../src/infrastructure/database/home/sqlite-home-reader';
import { SqliteOperationTypeReader } from '../../src/infrastructure/database/operation-types/sqlite-operation-type-reader';
import { SqliteOperationReader } from '../../src/infrastructure/database/operations/sqlite-operation-reader';
import { createDocuments } from '../support/create-documents';
import { createInventory, inventoryCard, searchInventory } from '../support/create-inventory';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { createOperationTypeCommands } from '../support/operation-type-commands';
import { seedConfiguration } from '../support/seed-configuration';

type Database = BetterSqlite3.Database;

let context: DatabaseContext;
let sqlite: Database;

beforeEach(() => {
  context = openDatabase(':memory:');
  sqlite = context.sqlite;
  seedConfiguration(sqlite);
  // `receipt-external`: «Видаткова накладна» required, «Акт приймання-передачі» and
  // «Роздавальна відомість» optional.
  sqlite.exec(`
    UPDATE operation_type_document_types SET is_required = 0
      WHERE operation_type_id = 'receipt-external' AND document_type_id = 'transfer-act';
    INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required)
      VALUES ('receipt-external', 'distribution-sheet', 0);
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('inventory-a', '10001', 'Стіл', 'шт.', 120000);
    INSERT INTO locations (id, name) VALUES ('warehouse', 'Склад');
    INSERT INTO documents (id, document_type_id, status_id) VALUES
      ('invoice-1', 'expense-invoice', 'drafted'),
      ('invoice-2', 'expense-invoice', 'drafted'),
      ('act-1', 'transfer-act', 'drafted'),
      ('sheet-1', 'distribution-sheet', 'drafted');
  `);
});

afterEach(() => context.close());

function commands() {
  return createOperationCommands(createOperationFixture(sqlite));
}

function receipt(
  basisDocumentIds: readonly string[],
  state: OperationDraft['state'] = 'POSTED',
): OperationDraft {
  return {
    operationTypeId: 'receipt-external',
    state,
    operationDate: '2026-08-13',
    note: null,
    basisDocumentIds,
    source: null,
    destination: { locationId: 'warehouse', personId: null },
    lines: [{ inventoryItemId: 'inventory-a', quantityMilli: 1000, servedSince: null }],
  };
}

const operationCount = () =>
  (sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get() as { count: number }).count;
const storedBasis = () =>
  sqlite
    .prepare(
      'SELECT operation_id AS operationId, document_id AS documentId FROM operation_basis_documents ORDER BY rowid',
    )
    .all();
const links = () =>
  sqlite
    .prepare(
      `SELECT source_document_id AS source, target_document_id AS target
       FROM document_links ORDER BY source_document_id, target_document_id`,
    )
    .all();

async function posted(draft: OperationDraft): Promise<string> {
  const result = await commands().post(draft);
  if (!result.ok) throw new Error(result.error.code);
  return result.value.id;
}

describe('operation basis documents', () => {
  it('posts with a required and an optional basis and returns both', async () => {
    const result = await commands().post(receipt(['act-1', 'invoice-1']));

    expect(result).toMatchObject({ ok: true, value: { basisDocumentIds: ['act-1', 'invoice-1'] } });
    if (!result.ok) return;
    expect(storedBasis()).toEqual([
      { operationId: result.value.id, documentId: 'act-1' },
      { operationId: result.value.id, documentId: 'invoice-1' },
    ]);
  });

  it('refuses posting without a required basis and names every missing type', async () => {
    sqlite.exec(
      "UPDATE operation_type_document_types SET is_required = 1 WHERE operation_type_id = 'receipt-external' AND document_type_id = 'transfer-act'",
    );

    const result = await commands().post(receipt(['sheet-1']));

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'BASIS_DOCUMENT_REQUIRED',
        message:
          'Не додано обовʼязкові документи-підстави: Акт приймання-передачі, Видаткова накладна',
        documentTypeIds: ['transfer-act', 'expense-invoice'],
      },
    });
    expect(operationCount()).toBe(0);
    expect(storedBasis()).toEqual([]);
  });

  it('saves a draft without the required basis', async () => {
    const result = await commands().post(receipt([], 'DRAFT'));

    expect(result).toMatchObject({ ok: true, value: { state: 'DRAFT', basisDocumentIds: [] } });
  });

  it('refuses two documents of one type, also for a draft', async () => {
    for (const state of ['DRAFT', 'POSTED'] as const) {
      const result = await commands().post(receipt(['invoice-1', 'invoice-2'], state));

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'BASIS_DOCUMENT_TYPE_DUPLICATE', documentTypeId: 'expense-invoice' },
      });
    }
    expect(operationCount()).toBe(0);
  });

  it('refuses posting a draft whose basis type left the list', async () => {
    const draftId = await posted(receipt(['invoice-1', 'act-1'], 'DRAFT'));
    sqlite.exec(
      "DELETE FROM operation_type_document_types WHERE operation_type_id = 'receipt-external' AND document_type_id = 'transfer-act'",
    );

    const result = await commands().update(draftId, receipt(['invoice-1', 'act-1']));

    expect(result).toEqual({
      ok: false,
      error: {
        code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED',
        message: 'Цей тип документа не є допустимою підставою для цього типу операції',
        documentTypeId: 'transfer-act',
      },
    });
    expect(sqlite.prepare('SELECT state FROM operations').all()).toEqual([{ state: 'DRAFT' }]);
    expect(links()).toEqual([]);
  });

  it('writes nothing when a basis document disappeared', async () => {
    sqlite.exec("DELETE FROM documents WHERE id = 'act-1'");

    const result = await commands().post(receipt(['invoice-1', 'act-1']));

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'REFERENCE_NOT_FOUND', referenceType: 'DOCUMENT', referenceId: 'act-1' },
    });
    expect(operationCount()).toBe(0);
    expect(storedBasis()).toEqual([]);
    expect(links()).toEqual([]);
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM balances').get()).toEqual({ count: 0 });
  });

  it('links every pair of basis documents on posting', async () => {
    await posted(receipt(['invoice-1', 'act-1', 'sheet-1']));

    expect(links()).toEqual([
      { source: 'act-1', target: 'sheet-1' },
      { source: 'invoice-1', target: 'act-1' },
      { source: 'invoice-1', target: 'sheet-1' },
    ]);
  });

  it('does not link basis documents of a draft', async () => {
    const draftId = await posted(receipt(['invoice-1', 'act-1'], 'DRAFT'));
    expect(links()).toEqual([]);

    const result = await commands().update(draftId, receipt(['invoice-1', 'act-1']));

    expect(result).toMatchObject({ ok: true, value: { state: 'POSTED' } });
    expect(links()).toEqual([{ source: 'invoice-1', target: 'act-1' }]);
  });

  it('does not duplicate a link that exists in either direction', async () => {
    sqlite.exec(
      "INSERT INTO document_links (source_document_id, target_document_id) VALUES ('act-1', 'invoice-1')",
    );

    const result = await commands().post(receipt(['invoice-1', 'act-1']));

    expect(result.ok).toBe(true);
    expect(links()).toEqual([{ source: 'act-1', target: 'invoice-1' }]);
  });

  it('keeps links after the posted operation is deleted', async () => {
    const operationId = await posted(receipt(['invoice-1', 'act-1']));

    expect(await commands().deletePosted(operationId)).toEqual({ ok: true, value: undefined });

    expect(storedBasis()).toEqual([]);
    expect(links()).toEqual([{ source: 'invoice-1', target: 'act-1' }]);
  });

  it('keeps a deactivated required type required', async () => {
    sqlite.exec("UPDATE document_types SET is_active = 0 WHERE id = 'expense-invoice'");

    expect(await commands().post(receipt(['act-1']))).toMatchObject({
      ok: false,
      error: { code: 'BASIS_DOCUMENT_REQUIRED', documentTypeIds: ['expense-invoice'] },
    });
    expect(await commands().post(receipt(['invoice-1']))).toMatchObject({ ok: true });
  });
});

describe('reads of operation basis documents', () => {
  const basis = (documentId: string, documentTypeId: string, documentTypeName: string) => ({
    documentId,
    documentTypeId,
    documentTypeName,
    number: null,
    documentDate: null,
    statusName: 'Оформлено',
  });

  it('returns the bases in basis order on the card and the journal row', async () => {
    const operationId = await posted(receipt(['sheet-1', 'act-1', 'invoice-1']));
    sqlite.exec(
      "DELETE FROM operation_type_document_types WHERE operation_type_id = 'receipt-external' AND document_type_id = 'distribution-sheet'",
    );
    const reader = new SqliteOperationReader(sqlite);
    const expected = [
      basis('invoice-1', 'expense-invoice', 'Видаткова накладна'),
      basis('act-1', 'transfer-act', 'Акт приймання-передачі'),
      basis('sheet-1', 'distribution-sheet', 'Роздавальна відомість'),
    ];

    expect(await reader.getCard(operationId)).toMatchObject({
      ok: true,
      value: { basisDocuments: expected },
    });
    expect(await reader.list({ limit: 50, offset: 0 })).toMatchObject({
      ok: true,
      value: { items: [{ id: operationId, basisDocuments: expected }] },
    });
  });

  it('shows the operation on the card of its second basis', async () => {
    const operationId = await posted(receipt(['invoice-1', 'act-1']));

    const card = await createDocuments(sqlite).queries.getCard('act-1');

    expect(card).toMatchObject({ ok: true, value: { linkedOperations: [{ id: operationId }] } });
  });

  it('lists both bases on the inventory card and filters inventory by the second one', async () => {
    await posted(receipt(['invoice-1', 'act-1']));
    const inventory = createInventory(sqlite);

    expect(
      (await inventoryCard(inventory, 'inventory-a'))?.documents
        .map((document) => document.id)
        .sort(),
    ).toEqual(['act-1', 'invoice-1']);
    expect(
      (await searchInventory(inventory, { query: '', documentId: 'act-1' })).items.map(
        (item) => item.id,
      ),
    ).toEqual(['inventory-a']);
  });

  it('refuses deleting the second basis of an operation', async () => {
    await posted(receipt(['invoice-1', 'act-1']));

    expect(await createDocuments(sqlite).commands.delete({ id: 'act-1' })).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_HAS_OPERATIONS', operationCount: 1 },
    });
  });

  it('drops the signed-without-posting reminder for every basis once posted', async () => {
    sqlite.exec("UPDATE documents SET is_signed = 1 WHERE id IN ('invoice-1', 'act-1')");
    const reminded = async () => {
      const reminders = await new SqliteHomeReader(sqlite).getReminders();
      if (!reminders.ok) throw new Error(reminders.error.code);
      return reminders.value.signedWithoutPostedOperation.items
        .map((item) => item.documentId)
        .sort();
    };
    expect(await reminded()).toEqual(['act-1', 'invoice-1']);

    await posted(receipt(['invoice-1', 'act-1']));

    expect(await reminded()).toEqual([]);
  });

  it('sees posted operations of the type of the second basis', async () => {
    const writer = new SqliteDocumentTypeWriter();
    expect(writer.hasPostedBasisOperations(sqlite, { id: 'transfer-act' })).toBe(false);

    await posted(receipt(['invoice-1', 'act-1']));

    expect(writer.hasPostedBasisOperations(sqlite, { id: 'transfer-act' })).toBe(true);
  });
});

it('uses Ukrainian basis order for configuration, cards and journal rows with historical types last', async () => {
  const names = [
    'Акт',
    'акт',
    'Грамота',
    'Ґрунт',
    'Дозвіл',
    'Етап',
    'Єдність',
    'Журнал',
    'Ич',
    'Індекс',
    'Їжа',
    'Йота',
  ];
  const ids = names.map((_, index) => `uk-type-${String(index).padStart(2, '0')}`);
  const type = sqlite.prepare('INSERT INTO document_types (id, name) VALUES (?, ?)');
  const rule = sqlite.prepare(
    'INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required) VALUES (?, ?, ?)',
  );
  const document = sqlite.prepare(
    'INSERT INTO documents (id, document_type_id, status_id) VALUES (?, ?, ?)',
  );
  sqlite
    .prepare('DELETE FROM operation_type_document_types WHERE operation_type_id = ?')
    .run('receipt-external');
  names.forEach((name, index) => {
    type.run(ids[index], name);
    sqlite
      .prepare(
        'INSERT INTO document_type_statuses (document_type_id, status_id, sort_order) VALUES (?, ?, 0)',
      )
      .run(ids[index], 'drafted');
    rule.run('receipt-external', ids[index], index === names.length - 1 ? 1 : 0);
    document.run(`uk-document-${index}`, ids[index], 'drafted');
  });
  const configuration = new SqliteOperationTypeReader(sqlite).find('receipt-external');
  expect(
    configuration.ok && configuration.value.basisDocuments.map((basis) => basis.documentTypeId),
  ).toEqual([ids[11], ...ids.slice(0, 11)]);
  const operationId = await posted(
    receipt(names.map((_, index) => `uk-document-${index}`).reverse()),
  );
  // Historical bases no longer in the type's list sort last, still by Ukrainian alphabet.
  sqlite
    .prepare('DELETE FROM operation_type_document_types WHERE document_type_id IN (?, ?)')
    .run(ids[5], ids[6]);
  const expected = [ids[11], ...ids.slice(0, 5), ...ids.slice(7, 11), ids[5], ids[6]];
  const reader = new SqliteOperationReader(sqlite);
  const card = await reader.getCard(operationId);
  expect(card.ok && card.value?.basisDocuments.map((basis) => basis.documentTypeId)).toEqual(
    expected,
  );
  const list = await reader.list({ limit: 20, offset: 0 });
  expect(
    list.ok && list.value.items[0]?.basisDocuments.map((basis) => basis.documentTypeId),
  ).toEqual(expected);
});

async function configureAlternatives() {
  expect(
    (
      await createOperationTypeCommands(sqlite).setBasisDocuments({
        operationTypeId: 'receipt-external',
        basisDocuments: [{ documentTypeId: 'expense-invoice', required: true }],
        basisDocumentGroups: [
          {
            id: 'transfer',
            name: 'Передача',
            documentTypeIds: ['transfer-act', 'distribution-sheet'],
          },
        ],
      })
    ).ok,
  ).toBe(true);
}

it('saves conflicting alternative draft but refuses posting without any journal or balance changes', async () => {
  await configureAlternatives();
  const id = await posted(receipt(['invoice-1', 'act-1', 'sheet-1'], 'DRAFT'));
  const before = storedBasis();
  expect(await commands().update(id, receipt(['invoice-1', 'act-1', 'sheet-1']))).toMatchObject({
    ok: false,
    error: { code: 'BASIS_DOCUMENT_GROUP_MULTIPLE', basisGroupId: 'transfer' },
  });
  expect(storedBasis()).toEqual(before);
  expect(sqlite.prepare('SELECT state FROM operations').all()).toEqual([{ state: 'DRAFT' }]);
  expect(sqlite.prepare('SELECT COUNT(*) AS count FROM balances').get()).toEqual({ count: 0 });
  expect(links()).toEqual([]);
});

it('refuses conflicting posted update atomically while retaining pair links', async () => {
  await configureAlternatives();
  const id = await posted(receipt(['invoice-1', 'act-1']));
  const before = storedBasis();
  const beforeBalances = sqlite.prepare('SELECT * FROM balances').all();
  const beforeLinks = links();
  expect(await commands().update(id, receipt(['invoice-1', 'act-1', 'sheet-1']))).toMatchObject({
    ok: false,
    error: { code: 'BASIS_DOCUMENT_GROUP_MULTIPLE' },
  });
  expect(storedBasis()).toEqual(before);
  expect(sqlite.prepare('SELECT * FROM balances').all()).toEqual(beforeBalances);
  expect(links()).toEqual(beforeLinks);
  expect(beforeLinks).toHaveLength(1);
});

it('revalidates removed group members on posting a historical draft', async () => {
  await configureAlternatives();
  const id = await posted(receipt(['invoice-1', 'act-1'], 'DRAFT'));
  expect(
    (
      await createOperationTypeCommands(sqlite).setBasisDocuments({
        operationTypeId: 'receipt-external',
        basisDocuments: [],
        basisDocumentGroups: [
          {
            id: 'transfer',
            name: 'Передача',
            documentTypeIds: ['expense-invoice', 'distribution-sheet'],
          },
        ],
      })
    ).ok,
  ).toBe(true);
  expect(await commands().update(id, receipt(['invoice-1', 'act-1']))).toMatchObject({
    ok: false,
    error: { code: 'BASIS_DOCUMENT_TYPE_NOT_ALLOWED', documentTypeId: 'transfer-act' },
  });
  expect(storedBasis()).toHaveLength(2);
});

it('sorts selected alternatives as required before optional singles', async () => {
  expect(
    (
      await createOperationTypeCommands(sqlite).setBasisDocuments({
        operationTypeId: 'receipt-external',
        basisDocuments: [{ documentTypeId: 'transfer-act', required: false }],
        basisDocumentGroups: [
          { id: 'g', name: 'Підстава', documentTypeIds: ['expense-invoice', 'distribution-sheet'] },
        ],
      })
    ).ok,
  ).toBe(true);
  const id = await posted(receipt(['act-1', 'invoice-1']));
  const card = await new SqliteOperationReader(sqlite).getCard(id);
  expect(card.ok && card.value?.basisDocuments.map((basis) => basis.documentId)).toEqual([
    'invoice-1',
    'act-1',
  ]);
});
