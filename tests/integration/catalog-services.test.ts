import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CatalogQueryError } from '../../src/application/ports/catalog-repositories';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { ManageDocuments } from '../../src/application/use-cases/documents/manage-documents';
import { ManageReferences } from '../../src/application/use-cases/references/manage-references';
import {
  openDatabase,
  type DatabaseContext,
} from '../../src/infrastructure/database/connection';
import {
  SqliteInventoryRepository,
  SqliteDocumentRepository,
  SqliteReferenceRepository,
} from '../../src/infrastructure/database/sqlite-catalog-repositories';

const databaseContexts: DatabaseContext[] = [];
const databaseDirectories = new Set<string>();

function openTestDatabase(): DatabaseContext {
  const directory = mkdtempSync(join(tmpdir(), 'property-accounting-catalog-'));
  databaseDirectories.add(directory);
  const context = openDatabase(join(directory, 'accounting.sqlite'));
  databaseContexts.push(context);
  return context;
}

function createInventoryService(context: DatabaseContext): ManageInventory {
  return new ManageInventory(new SqliteInventoryRepository(context.sqlite));
}

function createReferenceService(context: DatabaseContext): ManageReferences {
  return new ManageReferences(new SqliteReferenceRepository(context.sqlite));
}

function createDocumentService(context: DatabaseContext): ManageDocuments {
  return new ManageDocuments(new SqliteDocumentRepository(context.sqlite));
}

function seedInventoryCard(context: DatabaseContext): void {
  context.sqlite.exec(`
    INSERT INTO inventory_items
      (id, inventory_number, name, unit, unit_price_minor, book_number, sheet)
    VALUES
      ('inventory-main', '11160641706814400000', 'Office Chair', 'шт.', 12345, '7', '19'),
      ('inventory-prefix', '111606417068144000001', 'Інше майно', 'шт.', 500, '8', '20');

    INSERT INTO locations (id, name)
    VALUES ('location-a', 'Підрозділ А');

    INSERT INTO responsible_people (id, name)
    VALUES
      ('person-a', 'Олена Коваль'),
      ('person-b', 'Іван Петренко');

    INSERT INTO document_types (id, name)
    VALUES ('type-receipt', 'Накладна');

    INSERT INTO statuses (id, name)
    VALUES ('status-posted', 'Проведено');

    INSERT INTO document_type_statuses (document_type_id, status_id, sort_order)
    VALUES ('type-receipt', 'status-posted', 0);

    INSERT INTO documents
      (id, document_type_id, number, document_date, status_id, note)
    VALUES
      ('document-a', 'type-receipt', 'R-1', '2026-08-10', 'status-posted', 'Перша партія'),
      ('document-b', 'type-receipt', 'R-2', '2026-08-11', 'status-posted', NULL);

    INSERT INTO operations (
      id, kind, state, operation_date, document_id,
      source_location_id, source_person_id,
      destination_location_id, destination_person_id,
      created_at, updated_at
    ) VALUES
      (
        'operation-a', 'RECEIPT', 'POSTED', '2026-08-10', 'document-a',
        NULL, NULL, 'location-a', 'person-a',
        '2026-08-10T10:00:00.000Z', '2026-08-10T10:00:00.000Z'
      ),
      (
        'operation-b', 'RECEIPT', 'POSTED', '2026-08-11', 'document-b',
        NULL, NULL, 'location-a', 'person-b',
        '2026-08-11T10:00:00.000Z', '2026-08-11T10:00:00.000Z'
      );

    INSERT INTO operation_lines
      (id, operation_id, inventory_item_id, quantity, created_at)
    VALUES
      ('line-a', 'operation-a', 'inventory-main', 2, '2026-08-10T10:00:00.000Z'),
      ('line-b', 'operation-b', 'inventory-main', 3, '2026-08-11T10:00:00.000Z');

    INSERT INTO balances
      (inventory_item_id, location_id, responsible_person_id, quantity)
    VALUES
      ('inventory-main', 'location-a', 'person-a', 2),
      ('inventory-main', 'location-a', 'person-b', 3);
  `);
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

describe('inventory catalog service', () => {
  it('searches exact text numbers, names case-insensitively, and book or sheet values', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const exactNumber = await inventory.search({
      query: '11160641706814400000',
    });
    const name = await inventory.search({ query: 'office chair' });
    const book = await inventory.search({ query: '7' });
    const sheet = await inventory.search({ query: '19' });

    expect(exactNumber.items.map(({ id }) => id)).toEqual(['inventory-main']);
    expect(exactNumber.limit).toBe(50);
    expect(name.items.map(({ id }) => id)).toEqual(['inventory-main']);
    expect(book.items.map(({ id }) => id)).toEqual(['inventory-main']);
    expect(sheet.items.map(({ id }) => id)).toEqual(['inventory-main']);
    expect(exactNumber.items[0]).toMatchObject({
      inventoryNumber: '11160641706814400000',
      totalQuantity: 5,
      totalValueMinor: 61725,
    });
  });

  it('returns holder distribution, operation history, and linked documents on the inventory card', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    const inventory = createInventoryService(context);

    const card = await inventory.getCard('inventory-main');

    expect(card).toMatchObject({
      id: 'inventory-main',
      totalQuantity: 5,
      totalValueMinor: 61725,
    });
    expect(card?.holderDistribution).toEqual([
      {
        locationId: 'location-a',
        locationName: 'Підрозділ А',
        personId: 'person-b',
        personName: 'Іван Петренко',
        quantity: 3,
      },
      {
        locationId: 'location-a',
        locationName: 'Підрозділ А',
        personId: 'person-a',
        personName: 'Олена Коваль',
        quantity: 2,
      },
    ]);
    expect(card?.operationHistory).toEqual([
      expect.objectContaining({
        id: 'operation-b',
        operationDate: '2026-08-11',
        quantity: 3,
        documentId: 'document-b',
      }),
      expect.objectContaining({
        id: 'operation-a',
        operationDate: '2026-08-10',
        quantity: 2,
        documentId: 'document-a',
      }),
    ]);
    expect(card?.documents.map(({ number }) => number)).toEqual(['R-2', 'R-1']);
  });

  it('lists a linked document once when several operations use it', async () => {
    const context = openTestDatabase();
    seedInventoryCard(context);
    context.sqlite.exec(`
      INSERT INTO operations (
        id, kind, state, operation_date, document_id,
        destination_location_id, destination_person_id,
        created_at, updated_at
      ) VALUES (
        'operation-c', 'RECEIPT', 'POSTED', '2026-08-12', 'document-a',
        'location-a', 'person-a',
        '2026-08-12T10:00:00.000Z', '2026-08-12T10:00:00.000Z'
      );
      INSERT INTO operation_lines
        (id, operation_id, inventory_item_id, quantity, created_at)
      VALUES (
        'line-c', 'operation-c', 'inventory-main', 1,
        '2026-08-12T10:00:00.000Z'
      );
    `);

    const card = await createInventoryService(context).getCard('inventory-main');

    expect(card?.documents.map(({ number }) => number)).toEqual(['R-1', 'R-2']);
  });

  it('bounds pages and preserves a number identity while book and sheet edits create no operation', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);
    const created = await inventory.create({
      inventoryNumber: '00000000000000123',
      name: 'Ноутбук',
      unit: 'шт.',
      unitPriceMinor: 250050,
      bookNumber: '1',
      sheet: '2',
    });
    if (!created.ok) {
      throw new Error(`Inventory fixture failed: ${created.error.code}`);
    }

    const updated = await inventory.update(created.value.id, {
      name: 'Ноутбук службовий',
      bookNumber: '10',
      sheet: '25',
    });
    const duplicate = await inventory.create({
      inventoryNumber: '00000000000000123',
      name: 'Дублікат',
      unit: 'шт.',
      unitPriceMinor: 250050,
      bookNumber: null,
      sheet: null,
    });
    const archived = await inventory.archive(created.value.id);
    const incompatibleReuse = await inventory.create({
      inventoryNumber: '00000000000000123',
      name: 'Нова картка',
      unit: 'компл.',
      unitPriceMinor: 250051,
      bookNumber: null,
      sheet: null,
    });
    const page = await inventory.search({ query: '', limit: 500 });

    expect(updated).toMatchObject({
      ok: true,
      value: {
        inventoryNumber: '00000000000000123',
        unit: 'шт.',
        unitPriceMinor: 250050,
        bookNumber: '10',
        sheet: '25',
      },
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: 'ACTIVE_INVENTORY_NUMBER_EXISTS' },
    });
    expect(archived).toEqual({ ok: true, value: undefined });
    expect(incompatibleReuse).toMatchObject({
      ok: false,
      error: { code: 'INVENTORY_IDENTITY_IMMUTABLE' },
    });
    expect(page.limit).toBe(200);
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM operations').get(),
    ).toEqual({ count: 0 });
  });
});

describe('reference catalog service', () => {
  it('keeps multiple responsible people independently assigned at one location', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const inventory = createInventoryService(context);
    const location = await references.createLocation('Підрозділ А');
    const firstPerson = await references.createResponsiblePerson('Олена Коваль');
    const secondPerson = await references.createResponsiblePerson('Іван Петренко');
    const inventoryItem = await inventory.create({
      inventoryNumber: '10001',
      name: 'Стіл',
      unit: 'шт.',
      unitPriceMinor: 10000,
      bookNumber: null,
      sheet: null,
    });
    if (!location.ok || !firstPerson.ok || !secondPerson.ok || !inventoryItem.ok) {
      throw new Error('Reference fixture could not be created');
    }

    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, responsible_person_id, quantity)
         VALUES (?, ?, ?, ?), (?, ?, ?, ?)`,
      )
      .run(
        inventoryItem.value.id,
        location.value.id,
        firstPerson.value.id,
        2,
        inventoryItem.value.id,
        location.value.id,
        secondPerson.value.id,
        3,
      );

    const card = await inventory.getCard(inventoryItem.value.id);
    expect(card?.holderDistribution).toEqual([
      {
        locationId: location.value.id,
        locationName: 'Підрозділ А',
        personId: secondPerson.value.id,
        personName: 'Іван Петренко',
        quantity: 3,
      },
      {
        locationId: location.value.id,
        locationName: 'Підрозділ А',
        personId: firstPerson.value.id,
        personName: 'Олена Коваль',
        quantity: 2,
      },
    ]);
  });

  it('persists dynamic type-status order without relying on built-in status names', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documentType = await references.createDocumentType('Спеціальний акт');
    const waiting = await references.createStatus('Очікує підпису');
    const registered = await references.createStatus('Зареєстровано вручну');
    if (!documentType.ok || !waiting.ok || !registered.ok) {
      throw new Error('Status fixture could not be created');
    }

    const configured = await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [registered.value.id, waiting.value.id],
    );
    const duplicate = await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [waiting.value.id, waiting.value.id],
    );
    const order = await references.listDocumentTypeStatuses(
      documentType.value.id,
      true,
    );

    expect(configured).toMatchObject({
      ok: true,
      value: [
        { statusName: 'Зареєстровано вручну', sortOrder: 0 },
        { statusName: 'Очікує підпису', sortOrder: 1 },
      ],
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_STATUS_CONFIGURATION' },
    });
    expect(order.map(({ statusName }) => statusName)).toEqual([
      'Зареєстровано вручну',
      'Очікує підпису',
    ]);
  });

  it('renames and deactivates used references while retaining their rows and relations', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const inventory = createInventoryService(context);
    const location = await references.createLocation('Склад');
    const person = await references.createResponsiblePerson('Марія Бондар');
    const documentType = await references.createDocumentType('Накладна');
    const status = await references.createStatus('В роботі');
    const inventoryItem = await inventory.create({
      inventoryNumber: '10002',
      name: 'Шафа',
      unit: 'шт.',
      unitPriceMinor: 20000,
      bookNumber: null,
      sheet: null,
    });
    if (
      !location.ok || !person.ok || !documentType.ok || !status.ok ||
      !inventoryItem.ok
    ) {
      throw new Error('Used reference fixture could not be created');
    }
    const configured = await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [status.value.id],
    );
    if (!configured.ok) {
      throw new Error('Status configuration fixture could not be created');
    }
    context.sqlite
      .prepare(
        `INSERT INTO balances
          (inventory_item_id, location_id, responsible_person_id, quantity)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        inventoryItem.value.id,
        location.value.id,
        person.value.id,
        1,
      );
    context.sqlite
      .prepare(
        `INSERT INTO documents
          (id, document_type_id, number, document_date, status_id)
         VALUES ('used-document', ?, 'N-1', '2026-08-13', ?)`,
      )
      .run(documentType.value.id, status.value.id);

    const renamed = await references.updateResponsiblePerson(
      person.value.id,
      'Марія Бондаренко',
    );
    const results = await Promise.all([
      references.deactivateLocation(location.value.id),
      references.deactivateResponsiblePerson(person.value.id),
      references.deactivateDocumentType(documentType.value.id),
      references.deactivateStatus(status.value.id),
    ]);
    const allPeople = await references.listResponsiblePeople(true);

    expect(renamed).toMatchObject({
      ok: true,
      value: { name: 'Марія Бондаренко' },
    });
    expect(results).toEqual([
      { ok: true, value: undefined },
      { ok: true, value: undefined },
      { ok: true, value: undefined },
      { ok: true, value: undefined },
    ]);
    expect(allPeople).toEqual([
      expect.objectContaining({ name: 'Марія Бондаренко', isActive: false }),
    ]);
    expect(
      context.sqlite
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM locations WHERE id = ?) AS locations,
             (SELECT COUNT(*) FROM responsible_people WHERE id = ?) AS people,
             (SELECT COUNT(*) FROM document_types WHERE id = ?) AS documentTypes,
             (SELECT COUNT(*) FROM statuses WHERE id = ?) AS statuses,
             (SELECT COUNT(*) FROM documents WHERE id = 'used-document') AS documents,
             (SELECT COUNT(*) FROM balances WHERE inventory_item_id = ?) AS balances`,
        )
        .get(
          location.value.id,
          person.value.id,
          documentType.value.id,
          status.value.id,
          inventoryItem.value.id,
        ),
    ).toEqual({
      locations: 1,
      people: 1,
      documentTypes: 1,
      statuses: 1,
      documents: 1,
      balances: 1,
    });
  });

  it('reorders configured statuses without deleting a mapping used by a document', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Акт руху');
    const first = await references.createStatus('Перший');
    const second = await references.createStatus('Другий');
    if (!documentType.ok || !first.ok || !second.ok) {
      throw new Error('Reorder fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(documentType.value.id, [
      first.value.id,
      second.value.id,
    ]);
    const document = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'MOVE-1',
      documentDate: '2026-08-13',
      statusId: first.value.id,
      note: null,
    });
    if (!document.ok) {
      throw new Error('Used mapping fixture could not be created');
    }

    const reordered = await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [second.value.id, first.value.id],
    );

    expect(reordered).toMatchObject({
      ok: true,
      value: [
        { statusId: second.value.id, sortOrder: 0 },
        { statusId: first.value.id, sortOrder: 1 },
      ],
    });
    expect(await documents.getCard(document.value.document.id)).toMatchObject({
      id: document.value.document.id,
      statusId: first.value.id,
    });
  });

  it('retains a used type-status mapping when a replacement order omits it', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Акт збереження');
    const used = await references.createStatus('Використаний');
    const remaining = await references.createStatus('Залишається');
    if (!documentType.ok || !used.ok || !remaining.ok) {
      throw new Error('Used status fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(documentType.value.id, [
      used.value.id,
      remaining.value.id,
    ]);
    const document = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'KEEP-1',
      documentDate: '2026-08-13',
      statusId: used.value.id,
      note: null,
    });
    if (!document.ok) {
      throw new Error('Used status document could not be created');
    }

    const removal = await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [remaining.value.id],
    );

    expect(removal).toMatchObject({
      ok: false,
      error: { code: 'STATUS_CONFIGURATION_IN_USE' },
    });
    expect(
      await references.listDocumentTypeStatuses(documentType.value.id, true),
    ).toEqual([
      expect.objectContaining({ statusId: used.value.id, sortOrder: 0 }),
      expect.objectContaining({ statusId: remaining.value.id, sortOrder: 1 }),
    ]);
    expect(await documents.getCard(document.value.document.id)).toMatchObject({
      statusId: used.value.id,
    });
  });

  it('updates and lists every reference kind through its named application operation', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const location = await references.createLocation('Склад');
    const person = await references.createResponsiblePerson('Особа');
    const documentType = await references.createDocumentType('Тип');
    const status = await references.createStatus('Статус');
    if (!location.ok || !person.ok || !documentType.ok || !status.ok) {
      throw new Error('Reference update fixture could not be created');
    }

    const updates = await Promise.all([
      references.updateLocation(location.value.id, 'Склад 2'),
      references.updateResponsiblePerson(person.value.id, 'Особа 2'),
      references.updateDocumentType(documentType.value.id, 'Тип 2'),
      references.updateStatus(status.value.id, 'Статус 2'),
    ]);

    expect(updates).toEqual([
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Склад 2' }) }),
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Особа 2' }) }),
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Тип 2' }) }),
      expect.objectContaining({ ok: true, value: expect.objectContaining({ name: 'Статус 2' }) }),
    ]);
    expect(await references.listLocations()).toEqual([
      expect.objectContaining({ name: 'Склад 2' }),
    ]);
    expect(await references.listResponsiblePeople()).toEqual([
      expect.objectContaining({ name: 'Особа 2' }),
    ]);
    expect(await references.listDocumentTypes()).toEqual([
      expect.objectContaining({ name: 'Тип 2' }),
    ]);
    expect(await references.listStatuses()).toEqual([
      expect.objectContaining({ name: 'Статус 2' }),
    ]);
  });
});

describe('document catalog service', () => {
  it('accepts only configured dynamic statuses and validates document requisites', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Авторський тип');
    const allowedStatus = await references.createStatus('Очікує реєстрації');
    const rejectedStatus = await references.createStatus('Не для цього типу');
    if (!documentType.ok || !allowedStatus.ok || !rejectedStatus.ok) {
      throw new Error('Document status fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [allowedStatus.value.id],
    );

    const created = await documents.create({
      documentTypeId: documentType.value.id,
      number: ' A-001 ',
      documentDate: '2026-08-13',
      statusId: allowedStatus.value.id,
      note: ' Первинна примітка ',
    });
    const rejected = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'A-002',
      documentDate: '2026-08-13',
      statusId: rejectedStatus.value.id,
      note: null,
    });
    const invalidDate = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'A-003',
      documentDate: '2026-02-29',
      statusId: allowedStatus.value.id,
      note: null,
    });

    expect(created).toMatchObject({
      ok: true,
      value: {
        document: {
          documentTypeName: 'Авторський тип',
          number: 'A-001',
          documentDate: '2026-08-13',
          statusName: 'Очікує реєстрації',
          note: 'Первинна примітка',
        },
        warnings: [],
      },
    });
    expect(rejected).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
    expect(invalidDate).toMatchObject({
      ok: false,
      error: { code: 'DOCUMENT_DATE_INVALID' },
    });
  });

  it('allows a duplicate type-number-date key and returns the required non-blocking warning', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Накладна');
    const status = await references.createStatus('Зареєстровано');
    if (!documentType.ok || !status.ok) {
      throw new Error('Duplicate fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [status.value.id],
    );
    const input = {
      documentTypeId: documentType.value.id,
      number: 'N-10',
      documentDate: '2026-08-13',
      statusId: status.value.id,
      note: null,
    };

    const first = await documents.create(input);
    const second = await documents.create(input);

    expect(first).toMatchObject({ ok: true, value: { warnings: [] } });
    expect(second).toMatchObject({
      ok: true,
      value: {
        warnings: [
          {
            code: 'POSSIBLE_DUPLICATE_DOCUMENT',
            message: 'Можливий дублікат документа',
          },
        ],
      },
    });
    expect(
      context.sqlite.prepare('SELECT COUNT(*) AS count FROM documents').get(),
    ).toEqual({ count: 2 });
  });

  it('updates requisites and status only through configured persisted mappings', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Акт');
    const draft = await references.createStatus('Чернетка користувача');
    const signed = await references.createStatus('Підписано користувачем');
    const foreign = await references.createStatus('Сторонній статус');
    if (!documentType.ok || !draft.ok || !signed.ok || !foreign.ok) {
      throw new Error('Document update fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(documentType.value.id, [
      draft.value.id,
      signed.value.id,
    ]);
    const created = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'ACT-1',
      documentDate: '2026-08-01',
      statusId: draft.value.id,
      note: null,
    });
    if (!created.ok) {
      throw new Error('Document fixture could not be created');
    }

    const updated = await documents.update(created.value.document.id, {
      documentTypeId: documentType.value.id,
      number: 'ACT-1A',
      documentDate: '2026-08-02',
      statusId: draft.value.id,
      note: 'Уточнено',
    });
    const changedStatus = await documents.setStatus(
      created.value.document.id,
      signed.value.id,
    );
    const rejectedStatus = await documents.setStatus(
      created.value.document.id,
      foreign.value.id,
    );

    expect(updated).toMatchObject({
      ok: true,
      value: {
        document: {
          number: 'ACT-1A',
          documentDate: '2026-08-02',
          note: 'Уточнено',
        },
      },
    });
    expect(changedStatus).toMatchObject({
      ok: true,
      value: { statusName: 'Підписано користувачем' },
    });
    expect(rejectedStatus).toMatchObject({
      ok: false,
      error: { code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE' },
    });
  });

  it('links documents and operations and returns both relationships on the card', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const inventory = createInventoryService(context);
    const documentType = await references.createDocumentType('Заявка');
    const status = await references.createStatus('Створено');
    const location = await references.createLocation('Склад');
    const inventoryItem = await inventory.create({
      inventoryNumber: '10010',
      name: 'Принтер',
      unit: 'шт.',
      unitPriceMinor: 100000,
      bookNumber: null,
      sheet: null,
    });
    if (
      !documentType.ok || !status.ok || !location.ok || !inventoryItem.ok
    ) {
      throw new Error('Document link fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [status.value.id],
    );
    const source = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'R-1',
      documentDate: '2026-08-10',
      statusId: status.value.id,
      note: null,
    });
    const target = await documents.create({
      documentTypeId: documentType.value.id,
      number: 'R-2',
      documentDate: '2026-08-11',
      statusId: status.value.id,
      note: null,
    });
    if (!source.ok || !target.ok) {
      throw new Error('Linked documents could not be created');
    }
    context.sqlite
      .prepare(
        `INSERT INTO operations (
           id, kind, state, operation_date, document_id,
           destination_location_id, created_at, updated_at
         ) VALUES (
           'linked-operation', 'RECEIPT', 'POSTED', '2026-08-12', NULL,
           ?, '2026-08-12T10:00:00.000Z', '2026-08-12T10:00:00.000Z'
         )`,
      )
      .run(location.value.id);
    context.sqlite
      .prepare(
        `INSERT INTO operation_lines
          (id, operation_id, inventory_item_id, quantity)
         VALUES ('linked-line', 'linked-operation', ?, 1)`,
      )
      .run(inventoryItem.value.id);

    const documentLink = await documents.linkDocuments({
      sourceDocumentId: source.value.document.id,
      targetDocumentId: target.value.document.id,
    });
    const operationLink = await documents.linkOperation({
      documentId: source.value.document.id,
      operationId: 'linked-operation',
    });
    const card = await documents.getCard(source.value.document.id);

    expect(documentLink).toEqual({ ok: true, value: undefined });
    expect(operationLink).toEqual({ ok: true, value: undefined });
    expect(card?.linkedDocuments).toEqual([
      expect.objectContaining({ id: target.value.document.id, number: 'R-2' }),
    ]);
    expect(card?.linkedOperations).toEqual([
      expect.objectContaining({
        id: 'linked-operation',
        operationDate: '2026-08-12',
      }),
    ]);
    expect(
      context.sqlite
        .prepare('SELECT document_id AS documentId FROM operations WHERE id = ?')
        .get('linked-operation'),
    ).toEqual({ documentId: source.value.document.id });
  });

  it('lists documents with bounded pagination', async () => {
    const context = openTestDatabase();
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    const documentType = await references.createDocumentType('Відомість');
    const status = await references.createStatus('Готово');
    if (!documentType.ok || !status.ok) {
      throw new Error('Document list fixture could not be created');
    }
    await references.setDocumentTypeStatusOrder(
      documentType.value.id,
      [status.value.id],
    );
    await documents.create({
      documentTypeId: documentType.value.id,
      number: 'L-1',
      documentDate: '2026-08-13',
      statusId: status.value.id,
      note: null,
    });

    const page = await documents.list({ query: 'l-1', limit: 500 });

    expect(page.limit).toBe(200);
    expect(page.items).toEqual([
      expect.objectContaining({ number: 'L-1', statusName: 'Готово' }),
    ]);
  });
});

describe('catalog failure boundaries', () => {
  it('returns or throws only typed application failures after SQLite becomes unavailable', async () => {
    const context = openTestDatabase();
    const inventory = createInventoryService(context);
    const references = createReferenceService(context);
    const documents = createDocumentService(context);
    context.close();

    const inventoryFailure = await inventory.create({
      inventoryNumber: '90001',
      name: 'Недоступне майно',
      unit: 'шт.',
      unitPriceMinor: 1,
      bookNumber: null,
      sheet: null,
    });
    const documentFailure = await documents.create({
      documentTypeId: 'missing-type',
      number: 'D-1',
      documentDate: '2026-08-13',
      statusId: 'missing-status',
      note: null,
    });

    expect(inventoryFailure).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
    expect(documentFailure).toEqual({
      ok: false,
      error: {
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося виконати операцію з даними',
      },
    });
    await expect(references.listLocations()).rejects.toEqual(
      expect.objectContaining({
        name: 'CatalogQueryError',
        code: 'STORAGE_FAILURE',
        message: 'Не вдалося прочитати довідник',
      }),
    );
    await expect(inventory.search({ query: '' })).rejects.toBeInstanceOf(
      CatalogQueryError,
    );
  });
});
