import type { Result } from '../../src/domain/result';
import { createOperationCommands, createOperationFixture } from '../support/operation-fixture';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ManageOperationTypes } from '../../src/application/use-cases/operations/manage-operation-types';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { SqliteInventoryRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { createReferences } from '../support/create-references';
import { SqliteOperationReader } from '../../src/infrastructure/database/operations/sqlite-operation-reader';
import { seedConfiguration } from '../support/seed-configuration';
import { operationClock } from '../support/operation-clock';

const contexts: DatabaseContext[] = [];
const directories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-operations-'));
  directories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  contexts.push(context);
  seedConfiguration(context.sqlite);
  return context;
}

afterEach(() => {
  while (contexts.length > 0) {
    contexts.pop()?.close();
  }
  for (const directory of directories) {
    rmSync(directory, { recursive: true, force: true });
  }
  directories.clear();
});

async function seed(context: DatabaseContext) {
  const sqlite = context.sqlite;
  const references = createReferences(sqlite).commands;
  const operations = createOperationCommands(createOperationFixture(sqlite), operationClock);

  const location = await references.create({ kind: 'LOCATION', name: 'Основний склад' });
  const person = await references.create({ kind: 'RESPONSIBLE_PERSON', name: 'Іваненко І. І.' });
  const otherLocation = await references.create({ kind: 'LOCATION', name: 'Підрозділ' });
  const otherPerson = await references.create({
    kind: 'RESPONSIBLE_PERSON',
    name: 'Петренко П. П.',
  });
  if (!location.ok || !person.ok || !otherLocation.ok || !otherPerson.ok) {
    throw new Error('seed: reference');
  }

  const operationTypes = new ManageOperationTypes(new SqliteOperationTypeRepository(sqlite));
  const transferType = operationTypes.create({
    name: 'Тестове переміщення',
    primitive: 'TRANSFER',
    basisDocumentRequired: false,
  });
  const outgoingType = operationTypes.create({
    name: 'Тестове вибуття',
    primitive: 'OUTGOING',
    basisDocumentRequired: false,
  });
  const commissionType = operationTypes.create({
    name: 'Введення в експлуатацію',
    primitive: 'COMMISSION',
    basisDocumentRequired: false,
  });
  if (!transferType.ok || !outgoingType.ok || !commissionType.ok) {
    throw new Error('seed: operation type');
  }

  // The card is created by a direct write, not by `ManageInventory`: operation queries
  // are verified separately from the inventory catalog.
  const itemId = 'item-laptop';
  sqlite
    .prepare(
      `INSERT INTO inventory_items (id, inventory_number, name, unit, unit_price_minor)
       VALUES (?, '10-000-001', 'Ноутбук', 'шт', 250000)`,
    )
    .run(itemId);
  const item = { ok: true as const, value: { id: itemId } };

  const incomingTypeId = 'opening';
  const destination = { locationId: location.value.id, personId: person.value.id };

  const posted = await operations.post({
    operationTypeId: incomingTypeId,
    state: 'POSTED',
    operationDate: '2026-08-10',
    note: 'надходження',
    documentId: null,
    source: null,
    destination,
    lines: [{ inventoryItemId: item.value.id, quantityMilli: 5_000, servedSince: null }],
  });
  if (!posted.ok) throw new Error(`seed: post ${posted.error.code}`);

  const draft = await operations.post({
    operationTypeId: incomingTypeId,
    state: 'DRAFT',
    operationDate: '2026-08-12',
    note: null,
    documentId: null,
    source: null,
    destination,
    lines: [{ inventoryItemId: item.value.id, quantityMilli: 1_000, servedSince: null }],
  });
  if (!draft.ok) throw new Error('seed: draft');

  return {
    queries: new SqliteOperationReader(sqlite),
    itemId: item.value.id,
    locationName: location.value.name,
    personName: person.value.name,
    postedId: posted.value.id,
    draftId: draft.value.id,
    incomingTypeId,
    transferTypeId: transferType.value.id,
    outgoingTypeId: outgoingType.value.id,
    commissionTypeId: commissionType.value.id,
    operations,
    source: destination,
    destination: {
      locationId: otherLocation.value.id,
      personId: otherPerson.value.id,
    },
  };
}

describe('SqliteOperationReader.list', () => {
  it('carries the launch dates of every source share in the journal', async () => {
    const { queries, operations, source, destination, itemId, commissionTypeId, transferTypeId } =
      await seed(openTestDatabase());
    const commission = await operations.post({
      operationTypeId: commissionTypeId,
      state: 'POSTED',
      operationDate: '2026-08-11',
      note: null,
      documentId: null,
      source,
      destination: source,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2000, servedSince: null }],
    });
    if (!commission.ok) throw new Error(commission.error.code);
    const transfer = await operations.post({
      operationTypeId: transferTypeId,
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source,
      destination,
      lines: [
        { inventoryItemId: itemId, quantityMilli: 1000, servedSince: null },
        { inventoryItemId: itemId, quantityMilli: 1000, servedSince: '2026-08-11' },
      ],
    });
    if (!transfer.ok) throw new Error(transfer.error.code);
    const card = unwrap(await queries.getCard(transfer.value.id));
    expect(
      card?.lines.map((line) => [line.servedSince, line.sourceQuantityImpact?.beforeMilli]),
    ).toEqual(
      expect.arrayContaining([
        [null, 3_000],
        ['2026-08-11', 2_000],
      ]),
    );
    const page = unwrap(await queries.list({ state: 'POSTED', limit: 50, offset: 0 }));
    expect(page.items.find((row) => row.id === transfer.value.id)).toMatchObject({
      sourceServedSinceDates: [null, '2026-08-11'],
    });
    expect(page.items.find((row) => row.id === commission.value.id)).toMatchObject({
      sourceServedSinceDates: [null],
    });
  });

  it('віддає обидві операції, найновіша дата першою', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = unwrap(await queries.list({ state: 'ALL', limit: 50, offset: 0 }));
    expect(page.total).toBe(2);
    expect(page.items.map((row) => row.operationDate)).toEqual(['2026-08-12', '2026-08-10']);
  });

  it('несе кількість позицій і назву типу, але не рядки майна', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = unwrap(await queries.list({ state: 'POSTED', limit: 50, offset: 0 }));
    expect(page.items).toHaveLength(1);
    expect(page.items[0].lineCount).toBe(1);
    expect(page.items[0].operationTypeName).toBe('Початковий залишок');
    expect(page.items[0]).not.toHaveProperty('lines');
  });

  it('фільтрує за станом', async () => {
    const { queries, draftId } = await seed(openTestDatabase());
    const page = unwrap(await queries.list({ state: 'DRAFT', limit: 50, offset: 0 }));
    expect(page.items.map((row) => row.id)).toEqual([draftId]);
  });

  it('фільтрує за діапазоном дат включно', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const page = unwrap(
      await queries.list({
        state: 'ALL',
        dateFrom: '2026-08-10',
        dateTo: '2026-08-10',
        limit: 50,
        offset: 0,
      }),
    );
    expect(page.items.map((row) => row.id)).toEqual([postedId]);
  });

  it('фільтрує за типом операції', async () => {
    const { queries, incomingTypeId } = await seed(openTestDatabase());
    const matching = unwrap(
      await queries.list({
        state: 'ALL',
        operationTypeId: incomingTypeId,
        limit: 50,
        offset: 0,
      }),
    );
    const other = unwrap(
      await queries.list({
        state: 'ALL',
        operationTypeId: 'write-off',
        limit: 50,
        offset: 0,
      }),
    );
    expect(matching.total).toBe(2);
    expect(other.total).toBe(0);
  });

  it('editedOnly не повертає операції без дати редагування', async () => {
    const { queries } = await seed(openTestDatabase());
    const page = unwrap(
      await queries.list({ state: 'ALL', editedOnly: true, limit: 50, offset: 0 }),
    );
    expect(page.total).toBe(0);
  });

  it('editedOnly відбирає фактично редаговану проведену операцію', async () => {
    const { queries, operations, postedId, itemId, source } = await seed(openTestDatabase());
    const edited = await operations.update(postedId, {
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-10',
      note: 'виправлено',
      documentId: null,
      source: null,
      destination: source,
      lines: [{ inventoryItemId: itemId, quantityMilli: 5_000, servedSince: null }],
    });
    if (!edited.ok) throw new Error(`edit: ${edited.error.code}`);

    const page = unwrap(
      await queries.list({ state: 'ALL', editedOnly: true, limit: 50, offset: 0 }),
    );
    expect(page.items.map((row) => row.id)).toEqual([postedId]);
    expect(page.items[0].editedAt).not.toBeNull();
  });

  it('несе назви місця й особи отримувача', async () => {
    const { queries, locationName, personName } = await seed(openTestDatabase());
    const page = unwrap(await queries.list({ state: 'POSTED', limit: 50, offset: 0 }));
    expect(page.items[0].destinationLocationName).toBe(locationName);
    expect(page.items[0].destinationPersonName).toBe(personName);
    expect(page.items[0].sourceLocationName).toBeNull();
  });
});

describe('SqliteOperationReader.getCard', () => {
  it('віддає null для невідомої операції', async () => {
    const { queries } = await seed(openTestDatabase());
    await expect(queries.getCard('missing')).resolves.toEqual({ ok: true, value: null });
  });

  it('несе рядки з номером, найменуванням і одиницею', async () => {
    const { queries, postedId, itemId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(postedId));
    expect(card?.lines).toEqual([
      expect.objectContaining({
        inventoryItemId: itemId,
        inventoryNumber: '10-000-001',
        inventoryName: 'Ноутбук',
        unit: 'шт',
        quantityMilli: 5_000,
      }),
    ]);
  });

  it('НАДХОДЖЕННЯ: залишок отримувача поточний, залишок джерела — null', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(postedId));
    expect(card?.lines[0].destinationBalanceMilli).toBe(5_000);
    expect(card?.lines[0].sourceBalanceMilli).toBeNull();
  });

  it('проведене НАДХОДЖЕННЯ показує кількість до операції, додатну зміну й кількість після неї', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(postedId));

    expect(card?.lines[0].sourceQuantityImpact).toBeNull();
    expect(card?.lines[0].destinationQuantityImpact).toEqual({
      beforeMilli: 0,
      changeMilli: 5_000,
      afterMilli: 5_000,
    });
  });

  it('чернетка НАДХОДЖЕННЯ показує поточну кількість до операції та прогноз після проведення', async () => {
    const { queries, draftId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(draftId));

    expect(card?.lines[0].destinationQuantityImpact).toEqual({
      beforeMilli: 5_000,
      changeMilli: 1_000,
      afterMilli: 6_000,
    });
  });

  it('ПЕРЕМІЩЕННЯ: віддає поточні залишки обох власників', async () => {
    const { queries, operations, itemId, transferTypeId, source, destination } =
      await seed(openTestDatabase());
    const transfer = await operations.post({
      operationTypeId: transferTypeId,
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!transfer.ok) throw new Error(`transfer: ${transfer.error.code}`);

    const card = unwrap(await queries.getCard(transfer.value.id));
    expect(card?.lines[0].sourceBalanceMilli).toBe(3_000);
    expect(card?.lines[0].destinationBalanceMilli).toBe(2_000);
    expect(card?.lines[0].sourceQuantityImpact).toEqual({
      beforeMilli: 5_000,
      changeMilli: -2_000,
      afterMilli: 3_000,
    });
    expect(card?.lines[0].destinationQuantityImpact).toEqual({
      beforeMilli: 0,
      changeMilli: 2_000,
      afterMilli: 2_000,
    });
  });

  it('пізніше проведена чернетка заднім числом не змінює історичний вплив попередньої операції', async () => {
    const { queries, operations, itemId, transferTypeId, outgoingTypeId, source, destination } =
      await seed(openTestDatabase());
    const transfer = await operations.post({
      operationTypeId: transferTypeId,
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!transfer.ok) throw new Error(`transfer: ${transfer.error.code}`);

    const draft = await operations.post({
      operationTypeId: outgoingTypeId,
      state: 'DRAFT',
      operationDate: '2026-01-01',
      note: null,
      documentId: null,
      source: destination,
      destination: null,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!draft.ok) throw new Error(`draft: ${draft.error.code}`);

    const postedDraft = await operations.update(draft.value.id, {
      operationTypeId: outgoingTypeId,
      state: 'POSTED',
      operationDate: '2026-01-01',
      note: null,
      documentId: null,
      source: destination,
      destination: null,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!postedDraft.ok) throw new Error(`post draft: ${postedDraft.error.code}`);

    const card = unwrap(await queries.getCard(transfer.value.id));
    expect(card?.lines[0].destinationBalanceMilli).toBe(0);
    expect(card?.lines[0].destinationQuantityImpact).toEqual({
      beforeMilli: 0,
      changeMilli: 2_000,
      afterMilli: 2_000,
    });
  });

  it('ВИБУТТЯ: віддає поточний залишок джерела, а отримувача — null', async () => {
    const { queries, operations, itemId, outgoingTypeId, source } = await seed(openTestDatabase());
    const outgoing = await operations.post({
      operationTypeId: outgoingTypeId,
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source,
      destination: null,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!outgoing.ok) throw new Error(`outgoing: ${outgoing.error.code}`);

    const card = unwrap(await queries.getCard(outgoing.value.id));
    expect(card?.lines[0].sourceBalanceMilli).toBe(3_000);
    expect(card?.lines[0].destinationBalanceMilli).toBeNull();
    expect(card?.lines[0].sourceQuantityImpact).toEqual({
      beforeMilli: 5_000,
      changeMilli: -2_000,
      afterMilli: 3_000,
    });
    expect(card?.lines[0].destinationQuantityImpact).toBeNull();
  });

  it('чернетка не має впливу на залишок, але залишок отримувача все одно поточний', async () => {
    const { queries, draftId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(draftId));
    expect(card?.state).toBe('DRAFT');
    expect(card?.lines[0].destinationBalanceMilli).toBe(5_000);
  });

  it('відсутній рядок залишку читається як нуль, не як null', async () => {
    const context = openTestDatabase();
    const { queries, postedId } = await seed(context);
    context.sqlite.prepare('DELETE FROM balances').run();
    const card = unwrap(await queries.getCard(postedId));
    expect(card?.lines[0].destinationBalanceMilli).toBe(0);
  });

  it('ПЕРЕМІЩЕННЯ: картка несе ідентифікатори місця й особи обох боків, і вони збігаються з тими, що записала операція', async () => {
    const context = openTestDatabase();
    const { queries, operations, itemId, transferTypeId, source, destination } =
      await seed(context);
    const transfer = await operations.post({
      operationTypeId: transferTypeId,
      state: 'POSTED',
      operationDate: '2026-08-13',
      note: null,
      documentId: null,
      source,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!transfer.ok) throw new Error(`transfer: ${transfer.error.code}`);

    const card = unwrap(await queries.getCard(transfer.value.id));
    expect(card?.sourceLocationId).toBe(source.locationId);
    expect(card?.sourcePersonId).toBe(source.personId);
    expect(card?.destinationLocationId).toBe(destination.locationId);
    expect(card?.destinationPersonId).toBe(destination.personId);
  });

  it('НАДХОДЖЕННЯ: картка несе null у полях джерела, адже цей примітив джерела не має', async () => {
    const { queries, postedId } = await seed(openTestDatabase());
    const card = unwrap(await queries.getCard(postedId));
    expect(card?.sourceLocationId).toBeNull();
    expect(card?.sourcePersonId).toBeNull();
  });

  it('операція без підстави несе documentId: null і documentTypeId: null; операція з підставою — обидва задані', async () => {
    const context = openTestDatabase();
    const { queries, postedId, operations, itemId, source, destination } = await seed(context);

    // Verify that an operation without a document carries null for both values
    const cardWithoutDoc = unwrap(await queries.getCard(postedId));
    expect(cardWithoutDoc?.documentId).toBeNull();
    expect(cardWithoutDoc?.documentTypeId).toBeNull();

    // Create an operation with a document: insert operation_type, document_type, status and document
    const docTypeId = 'test-doc-type-id';
    const docId = 'test-doc-id';
    const opTypeIdWithDoc = 'test-op-type-with-doc';

    // Get a status from the database (the schema has standard statuses)
    const status = context.sqlite.prepare(`SELECT id FROM statuses LIMIT 1`).get() as
      { id: string } | undefined;
    if (!status) throw new Error('No statuses found in database');

    // Insert a document type
    context.sqlite
      .prepare(
        `INSERT INTO document_types (id, name, causes_movement, requires_number, requires_document_date, requires_register, requires_register_entry_number, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(docTypeId, 'Тестовий тип документа', 1, 0, 0, 0, 0, 1);

    // Link the document type to the status
    context.sqlite
      .prepare(
        `INSERT INTO document_type_statuses (document_type_id, status_id, sort_order, is_final)
       VALUES (?, ?, ?, ?)`,
      )
      .run(docTypeId, status.id, 0, 0);

    // Insert a document
    context.sqlite
      .prepare(
        `INSERT INTO documents (id, document_type_id, status_id, note)
       VALUES (?, ?, ?, ?)`,
      )
      .run(docId, docTypeId, status.id, 'тестовий документ');

    // Insert an operation type that allows this document
    context.sqlite
      .prepare(
        `INSERT INTO operation_types (id, name, primitive, basis_document_required, is_active)
       VALUES (?, ?, ?, ?, ?)`,
      )
      .run(opTypeIdWithDoc, 'Тип з документом', 'TRANSFER', 0, 1);

    // Allow the document for this operation type
    context.sqlite
      .prepare(
        `INSERT INTO operation_type_document_types (operation_type_id, document_type_id)
       VALUES (?, ?)`,
      )
      .run(opTypeIdWithDoc, docTypeId);

    // Create an operation with a document
    const operationWithDoc = await operations.post({
      operationTypeId: opTypeIdWithDoc,
      state: 'POSTED',
      operationDate: '2026-08-14',
      note: null,
      documentId: docId,
      source,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 1_000, servedSince: null }],
    });
    if (!operationWithDoc.ok) throw new Error(`operation with doc: ${operationWithDoc.error.code}`);

    // Verify that an operation with a document carries both values
    const cardWithDoc = unwrap(await queries.getCard(operationWithDoc.value.id));
    expect(cardWithDoc?.documentId).toBe(docId);
    expect(cardWithDoc?.documentTypeId).toBe(docTypeId);
  });
});

describe('SqliteOperationReader.availableBalances', () => {
  it('сума за комбінацією «номер + місце + особа» збігається з проєкцією після проведення двох операцій', async () => {
    const { queries, itemId, source } = await seed(openTestDatabase());
    const balances = unwrap(
      await queries.availableBalances({
        inventoryItemIds: [itemId],
        locationId: source.locationId,
        personId: source.personId,
      }),
    );
    expect(balances).toEqual([
      { inventoryItemId: itemId, servedSince: null, quantityMilli: 5_000 },
    ]);
  });

  it('та сама пара «номер + місце» з особою й без особи дає різні рядки', async () => {
    const context = openTestDatabase();
    const { queries, operations, itemId, source } = await seed(context);

    // Record one more operation into the source place without a person
    const noPersonDest = { locationId: source.locationId, personId: null };
    const withoutPerson = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-11',
      note: null,
      documentId: null,
      source: null,
      destination: noPersonDest,
      lines: [{ inventoryItemId: itemId, quantityMilli: 3_000, servedSince: null }],
    });
    if (!withoutPerson.ok) throw new Error(`without person: ${withoutPerson.error.code}`);

    const balances = unwrap(
      await queries.availableBalances({
        inventoryItemIds: [itemId],
        locationId: source.locationId,
        personId: null,
      }),
    );
    expect(balances).toEqual([
      { inventoryItemId: itemId, servedSince: null, quantityMilli: 3_000 },
    ]);
  });

  it('номер без залишку в результаті відсутній', async () => {
    const { queries, source } = await seed(openTestDatabase());
    const balances = unwrap(
      await queries.availableBalances({
        inventoryItemIds: ['nonexistent-item-id'],
        locationId: source.locationId,
        personId: source.personId,
      }),
    );
    expect(balances).toEqual([]);
  });
});

describe('частки в експлуатації', () => {
  async function commissionTwo(context: DatabaseContext) {
    const seeded = await seed(context);
    const commission = await seeded.operations.post({
      operationTypeId: seeded.commissionTypeId,
      state: 'POSTED',
      operationDate: '2026-10-05',
      note: null,
      documentId: null,
      source: seeded.source,
      destination: seeded.source,
      lines: [{ inventoryItemId: seeded.itemId, quantityMilli: 2_000, servedSince: null }],
    });
    if (!commission.ok) throw new Error(`commission: ${commission.error.code}`);
    return { ...seeded, commissionId: commission.value.id };
  }

  it('lists available shares per launch at a holder', async () => {
    const { queries, itemId, source } = await commissionTwo(openTestDatabase());
    const balances = unwrap(
      await queries.availableBalances({
        inventoryItemIds: [itemId],
        locationId: source.locationId,
        personId: source.personId,
      }),
    );
    expect(balances).toEqual([
      { inventoryItemId: itemId, servedSince: null, quantityMilli: 3_000 },
      { inventoryItemId: itemId, servedSince: '2026-10-05', quantityMilli: 2_000 },
    ]);
  });

  it('shows the service route of a commission line', async () => {
    const { queries, commissionId } = await commissionTwo(openTestDatabase());
    const card = unwrap(await queries.getCard(commissionId));
    expect(card?.lines).toEqual([
      expect.objectContaining({
        quantityMilli: 2_000,
        sourceServedSince: null,
        destinationServedSince: '2026-10-05',
        sourceBalanceMilli: 3_000,
        destinationBalanceMilli: 2_000,
        sourceQuantityImpact: { beforeMilli: 5_000, changeMilli: -2_000, afterMilli: 3_000 },
        destinationQuantityImpact: { beforeMilli: 0, changeMilli: 2_000, afterMilli: 2_000 },
      }),
    ]);
  });

  it('reports the historical impact per share when a holder has two launches', async () => {
    const seeded = await seed(openTestDatabase());
    const { operations, queries, itemId, source, destination } = seeded;
    const commission = (date: string, quantityMilli: number) =>
      operations.post({
        operationTypeId: seeded.commissionTypeId,
        state: 'POSTED',
        operationDate: date,
        note: null,
        documentId: null,
        source,
        destination: source,
        lines: [{ inventoryItemId: itemId, quantityMilli, servedSince: null }],
      });
    const first = await commission('2026-10-05', 2_000);
    const second = await commission('2026-10-06', 1_000);
    if (!first.ok || !second.ok) throw new Error('commission');
    const transfer = await operations.post({
      operationTypeId: seeded.transferTypeId,
      state: 'POSTED',
      operationDate: '2026-10-06',
      note: null,
      documentId: null,
      source,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 500, servedSince: '2026-10-05' }],
    });
    if (!transfer.ok) throw new Error(`transfer: ${transfer.error.code}`);

    const card = unwrap(await queries.getCard(transfer.value.id));

    expect(card?.lines[0]).toMatchObject({
      servedSince: '2026-10-05',
      sourceServedSince: '2026-10-05',
      destinationServedSince: '2026-10-05',
      sourceBalanceMilli: 1_500,
      sourceQuantityImpact: { beforeMilli: 2_000, changeMilli: -500, afterMilli: 1_500 },
      destinationQuantityImpact: { beforeMilli: 0, changeMilli: 500, afterMilli: 500 },
    });
  });

  it('keeps incoming lines without a service route', async () => {
    const { queries, postedId } = await commissionTwo(openTestDatabase());
    const card = unwrap(await queries.getCard(postedId));
    expect(card?.lines[0]).toMatchObject({
      sourceServedSince: null,
      destinationServedSince: null,
    });
  });
});

describe('SqliteOperationReader.sourcePeople', () => {
  it('віддає лише осіб із додатним залишком у вибраному місці', async () => {
    const context = openTestDatabase();
    const { queries, operations, itemId, outgoingTypeId, source, destination } =
      await seed(context);
    context.sqlite
      .prepare(
        "INSERT INTO responsible_people (id, name, created_at, updated_at) VALUES ('p-3', 'Сидоренко С. С.', '2026-08-01', '2026-08-01')",
      )
      .run();

    // An intake without a person into the same place and one with a person into another place must not appear in the response.
    const withoutPerson = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-11',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: source.locationId, personId: null },
      lines: [{ inventoryItemId: itemId, quantityMilli: 3_000, servedSince: null }],
    });
    const elsewhere = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-11',
      note: null,
      documentId: null,
      source: null,
      destination,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000, servedSince: null }],
    });
    // A person who received the inventory and gave it all away has a zero balance.
    const received = await operations.post({
      operationTypeId: 'opening',
      state: 'POSTED',
      operationDate: '2026-08-11',
      note: null,
      documentId: null,
      source: null,
      destination: { locationId: source.locationId, personId: 'p-3' },
      lines: [{ inventoryItemId: itemId, quantityMilli: 1_000, servedSince: null }],
    });
    const dispatched = await operations.post({
      operationTypeId: outgoingTypeId,
      state: 'POSTED',
      operationDate: '2026-08-12',
      note: null,
      documentId: null,
      source: { locationId: source.locationId, personId: 'p-3' },
      destination: null,
      lines: [{ inventoryItemId: itemId, quantityMilli: 1_000, servedSince: null }],
    });
    for (const result of [withoutPerson, elsewhere, received, dispatched]) {
      if (!result.ok) throw new Error(`seed: ${result.error.code}`);
    }

    expect(unwrap(await queries.sourcePeople({ locationId: source.locationId }))).toEqual([
      source.personId,
    ]);
  });
});

describe('same-date share queries', () => {
  async function sameDateShares() {
    const context = openTestDatabase();
    const seeded = await seed(context);
    const { operations, itemId, source, destination } = seeded;
    const post = async (
      operationTypeId: string,
      quantityMilli: number,
      from: typeof source | null,
      to: typeof source,
      servedSince: string | null,
    ) => {
      const result = await operations.post({
        operationTypeId,
        state: 'POSTED',
        operationDate: '2026-09-28',
        note: null,
        documentId: null,
        source: from,
        destination: to,
        lines: [{ inventoryItemId: itemId, quantityMilli, servedSince }],
      });
      if (!result.ok) throw new Error(result.error.code);
      return result.value.id;
    };
    await post(seeded.incomingTypeId, 1_036_000, null, source, null);
    await post(seeded.incomingTypeId, 1_315_000, null, destination, null);
    await post(seeded.commissionTypeId, 1_315_000, destination, destination, null);
    await post(seeded.commissionTypeId, 40_000, source, source, null);
    const firstTransfer = await post(
      seeded.transferTypeId,
      40_000,
      source,
      destination,
      '2026-09-28',
    );
    await post(seeded.commissionTypeId, 996_000, source, source, null);
    const secondTransfer = await post(
      seeded.transferTypeId,
      996_000,
      source,
      destination,
      '2026-09-28',
    );
    return { ...seeded, context, firstTransfer, secondTransfer };
  }

  it('available balances expose one same-date share', async () => {
    const { queries, itemId, destination } = await sameDateShares();
    expect(
      unwrap(await queries.availableBalances({ inventoryItemIds: [itemId], ...destination })),
    ).toEqual([{ inventoryItemId: itemId, servedSince: '2026-09-28', quantityMilli: 2_351_000 }]);
  });

  it('movement preview before/after uses the summed date balance', async () => {
    const { queries, operations, transferTypeId, itemId, source, destination, secondTransfer } =
      await sameDateShares();
    expect(
      unwrap(await queries.getCard(secondTransfer))?.lines[0].destinationQuantityImpact,
    ).toEqual({
      beforeMilli: 1_355_000,
      changeMilli: 996_000,
      afterMilli: 2_351_000,
    });
    const draft = await operations.post({
      operationTypeId: transferTypeId,
      state: 'DRAFT',
      operationDate: '2026-10-07',
      note: null,
      documentId: null,
      source: destination,
      destination: source,
      lines: [{ inventoryItemId: itemId, quantityMilli: 2_000_000, servedSince: '2026-09-28' }],
    });
    if (!draft.ok) throw new Error(draft.error.code);
    expect(unwrap(await queries.getCard(draft.value.id))?.lines[0].sourceQuantityImpact).toEqual({
      beforeMilli: 2_351_000,
      changeMilli: -2_000_000,
      afterMilli: 351_000,
    });
  });

  it('card preserves separate converted historical rows sharing one service date', async () => {
    const { context, queries, itemId, secondTransfer } = await sameDateShares();
    // A converted journal preserves the original lines; only current balances aggregate them.
    context.sqlite
      .prepare(
        `INSERT INTO operation_lines
      (id, operation_id, inventory_item_id, served_since, quantity_milli, created_at)
      SELECT 'converted-same-date-row', operation_id, inventory_item_id, served_since, 40_000, created_at
      FROM operation_lines WHERE operation_id = ?`,
      )
      .run(secondTransfer);
    context.sqlite
      .prepare(
        `UPDATE operation_lines SET quantity_milli = 956_000
      WHERE operation_id = ? AND id <> 'converted-same-date-row'`,
      )
      .run(secondTransfer);
    const card = unwrap(await queries.getCard(secondTransfer));
    expect(card?.lines).toHaveLength(2);
    expect(
      card?.lines.map((line) => ({
        inventoryItemId: line.inventoryItemId,
        servedSince: line.servedSince,
        quantityMilli: line.quantityMilli,
      })),
    ).toEqual(
      expect.arrayContaining([
        { inventoryItemId: itemId, servedSince: '2026-09-28', quantityMilli: 40_000 },
        { inventoryItemId: itemId, servedSince: '2026-09-28', quantityMilli: 956_000 },
      ]),
    );
    expect(unwrap(await queries.getCard(secondTransfer))?.lines).toEqual(card?.lines);
  });

  it('inventory history retains both transfers', async () => {
    const { context, itemId, firstTransfer, secondTransfer } = await sameDateShares();
    const card = await new SqliteInventoryRepository(context.sqlite).getCard(itemId);
    expect(
      card?.operationHistory.filter((row) => row.id === firstTransfer || row.id === secondTransfer),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: firstTransfer,
          quantityMilli: 40_000,
          sourceServedSince: '2026-09-28',
          destinationServedSince: '2026-09-28',
        }),
        expect.objectContaining({
          id: secondTransfer,
          quantityMilli: 996_000,
          sourceServedSince: '2026-09-28',
          destinationServedSince: '2026-09-28',
        }),
      ]),
    );
    expect(
      card?.operationHistory.filter((row) => row.id === firstTransfer || row.id === secondTransfer),
    ).toHaveLength(2);
  });
});

describe('operation reader storage failures', () => {
  it('returns STORAGE_FAILURE when loading journal tags fails', async () => {
    const context = openTestDatabase();
    const { queries, postedId } = await seed(context);
    const query = { state: 'POSTED' as const, limit: 50, offset: 0 };

    await expect(queries.list(query)).resolves.toEqual({
      ok: true,
      value: {
        items: [
          expect.objectContaining({
            id: postedId,
            state: 'POSTED',
            operationDate: '2026-08-10',
            tags: [],
          }),
        ],
        total: 1,
        limit: 50,
        offset: 0,
      },
    });
    context.sqlite.exec('DROP TABLE operation_tags');

    await expect(queries.list(query)).resolves.toEqual({
      ok: false,
      error: { code: 'STORAGE_FAILURE', message: 'Не вдалося виконати операцію з даними' },
    });
  });
});

/** Requires a successful read envelope before checking its screen value. */
function unwrap<Value>(result: Result<Value, { readonly code: string }>): Value {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}
