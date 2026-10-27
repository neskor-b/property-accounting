import { createOperationCommands, createOperationFixture } from './operation-fixture';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type BetterSqlite3 from 'better-sqlite3';
import { ResponsiblePeopleCommands } from '../../src/application/responsible-people/responsible-people-commands';
import { addCalendarDays } from '../../src/domain/calendar-date';
import type { Holder } from '../../src/domain/inventory/inventory';
import type { MovementPrimitive } from '../../src/domain/operations/movement';
import type { Result } from '../../src/domain/result';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteLocationAssignmentWriter } from '../../src/infrastructure/database/locations/sqlite-location-assignment-writer';
import { SqliteResponsiblePersonWriter } from '../../src/infrastructure/database/responsible-people/sqlite-responsible-person-writer';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { createInventory } from './create-inventory';
import { createDocuments } from './create-documents';
import { createDocumentTypeCommands } from './document-type-commands';
import { createOperationTypeCommands } from './operation-type-commands';
import { createReferences } from './create-references';

/** A failed use case in a seed is a defect of the seed itself, so it stops the run with the stable code. */
function unwrap<Value>(result: Result<Value, { code: string }>, step: string): Value {
  if (!result.ok) throw new Error(`${step}: ${result.error.code}`);
  return result.value;
}

const QUANTITY_UNIT = 1000;

/**
 * A developer's demo database: the real use cases build it, so every invariant the application
 * enforces holds. Needs a path to a file that does not exist yet.
 */
export async function seedDemoDatabase(input: {
  databasePath: string;
  today: string;
}): Promise<void> {
  const backupPath = `${input.databasePath}.pabak`;
  if (existsSync(input.databasePath) || existsSync(backupPath)) {
    throw new Error('Файл уже існує');
  }
  const context = openDatabase(input.databasePath);
  try {
    await fill({ sqlite: context.sqlite, today: input.today });
  } finally {
    context.close();
  }
  writeFileSync(
    backupPath,
    encodeBackupContainer({
      schemaStamp: SCHEMA_STAMP,
      createdAt: new Date().toISOString(),
      body: readFileSync(input.databasePath),
    }),
    { flag: 'wx' },
  );
}

async function fill(input: { sqlite: BetterSqlite3.Database; today: string }): Promise<void> {
  const { sqlite, today } = input;
  const weekAgo = addCalendarDays(today, -7);
  const threeDaysAgo = addCalendarDays(today, -3);
  const twoDaysAgo = addCalendarDays(today, -2);
  const references = createReferences(sqlite).commands;
  const transactions = new SqliteTransactionRunner(sqlite);
  const people = new ResponsiblePeopleCommands(
    transactions,
    new SqliteResponsiblePersonWriter(),
    new SqliteLocationAssignmentWriter(),
    randomUUID,
  );
  const documentTypes = createDocumentTypeCommands(sqlite);
  const documents = createDocuments(sqlite, {
    createId: randomUUID,
    now: () => `${today}T09:00:00.000Z`,
    today: () => today,
  });
  const operationTypes = createOperationTypeCommands(sqlite);
  const operations = createOperationCommands(createOperationFixture(sqlite), {
    createId: randomUUID,
    today: () => today,
  });
  const inventory = createInventory(sqlite);

  const mainStorageId = unwrap(
    await references.create({ kind: 'LOCATION', name: 'Основний склад' }),
    'main location',
  ).id;
  const medicalPointId = unwrap(
    await references.create({ kind: 'LOCATION', name: 'Медичний пункт' }),
    'medical location',
  ).id;
  const classroomId = unwrap(
    await references.create({ kind: 'LOCATION', name: 'Навчальний клас' }),
    'training location',
  ).id;
  const olenaId = unwrap(
    await people.create({
      name: 'Олена Коваль',
      gender: null,
      attributeValues: [],
      locationIds: [mainStorageId, classroomId],
    }),
    'person Olena',
  ).id;
  const andriiId = unwrap(
    await people.create({
      name: 'Андрій Бондар',
      gender: null,
      attributeValues: [],
      locationIds: [medicalPointId, classroomId],
    }),
    'person Andrii',
  ).id;

  const books = new Map<string, string>();
  for (const name of ['Книга №1', 'Книга №2']) {
    books.set(
      name,
      unwrap(await references.create({ kind: 'ACCOUNTING_BOOK', name }), `book ${name}`).id,
    );
  }
  const categories = new Map<string, string>();
  for (const name of ['Засоби захисту', 'Медицина', 'Обладнання']) {
    categories.set(
      name,
      unwrap(await references.create({ kind: 'INVENTORY_CATEGORY', name }), 'category').id,
    );
  }
  const sources = new Map<string, string>();
  for (const name of ['Закупівля', 'Благодійна допомога']) {
    sources.set(
      name,
      unwrap(await references.create({ kind: 'INVENTORY_SOURCE', name }), `source ${name}`).id,
    );
  }

  const statuses = new Map<string, string>();
  for (const name of ['Оформлено', 'Підписано', 'Закрито']) {
    statuses.set(
      name,
      unwrap(await references.create({ kind: 'STATUS', name }), `status ${name}`).id,
    );
  }
  const registerId = unwrap(
    await references.create({ kind: 'DOCUMENT_REGISTER', name: 'Журнал актів' }),
    'document register',
  ).id;

  const actTypeId = unwrap(
    await documentTypes.create({
      name: 'Акт приймання-передачі',
      causesMovement: true,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: true,
        requiresRegisterEntryNumber: true,
      },
    }),
    'movement document type',
  ).id;
  const orderTypeId = unwrap(
    await documentTypes.create({
      name: 'Наказ',
      causesMovement: false,
      requirements: {
        requiresNumber: true,
        requiresDocumentDate: true,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    }),
    'order document type',
  ).id;
  const statusRoute = ['Оформлено', 'Підписано', 'Закрито'].map((name) => statuses.get(name) ?? '');
  for (const documentTypeId of [actTypeId, orderTypeId]) {
    unwrap(
      await documentTypes.replaceStatusRoute({ documentTypeId, statusIds: statusRoute }),
      `status route ${documentTypeId}`,
    );
    unwrap(
      await documentTypes.setStatusFinality({
        documentTypeId,
        statusId: statuses.get('Закрито') ?? '',
        isFinal: true,
      }),
      `final status ${documentTypeId}`,
    );
  }

  unwrap(
    await documents.commands.create({
      documentTypeId: orderTypeId,
      number: '7',
      documentDate: threeDaysAgo,
      statusId: statuses.get('Оформлено') ?? '',
      registerId: null,
      registerEntryNumber: null,
      registeredOn: null,
      isSigned: false,
      note: 'Підготовка навчального майна',
    }),
    'order document',
  );
  const signedAct = unwrap(
    await documents.commands.create({
      documentTypeId: actTypeId,
      number: '12',
      documentDate: twoDaysAgo,
      statusId: statuses.get('Закрито') ?? '',
      registerId,
      registerEntryNumber: '12',
      registeredOn: twoDaysAgo,
      isSigned: false,
      note: 'Передача майна між підрозділами',
    }),
    'act document',
  );
  unwrap(
    await documents.commands.setSigned({ id: signedAct.document.id, isSigned: true }),
    'sign act document',
  );
  const typeIds = new Map<string, string>();
  const mechanisms: readonly (readonly [string, MovementPrimitive])[] = [
    ['Надходження', 'INCOMING'],
    ['Видача', 'TRANSFER'],
    ['Списання', 'OUTGOING'],
    ['Введення в експлуатацію', 'COMMISSION'],
    ['Повернення на склад', 'DECOMMISSION'],
  ];
  for (const [name, primitive] of mechanisms) {
    typeIds.set(
      name,
      unwrap(
        await operationTypes.create({ name, primitive, basisDocumentRequired: false }),
        'operation type',
      ).id,
    );
  }

  async function createCard(card: {
    number: string;
    name: string;
    unit: string;
    priceMinor: number;
    bookId: string | null;
    sheet: string | null;
    categoryId: string | null;
    sourceId: string | null;
  }): Promise<string> {
    return unwrap(
      await inventory.commands.create({
        nomenclatureNumber: card.number,
        inventoryNumber: null,
        name: card.name,
        unit: card.unit,
        unitPriceMinor: card.priceMinor,
        bookId: card.bookId,
        sheet: card.sheet,
        categoryId: card.categoryId,
        sourceId: card.sourceId,
        attachedDocumentId: null,
      }),
      `card ${card.number}`,
    ).id;
  }
  const vestId = await createCard({
    number: '1001',
    name: 'Бронежилет',
    unit: 'шт.',
    priceMinor: 850_000,
    bookId: books.get('Книга №1') ?? null,
    sheet: '12',
    categoryId: categories.get('Засоби захисту') ?? null,
    sourceId: sources.get('Закупівля') ?? null,
  });
  const helmetId = await createCard({
    number: '1002',
    name: 'Шолом',
    unit: 'шт.',
    priceMinor: 420_000,
    bookId: books.get('Книга №1') ?? null,
    sheet: '13',
    categoryId: categories.get('Засоби захисту') ?? null,
    sourceId: sources.get('Благодійна допомога') ?? null,
  });
  const medkitId = await createCard({
    number: '1003',
    name: 'Аптечка тактична',
    unit: 'компл.',
    priceMinor: 175_000,
    bookId: books.get('Книга №2') ?? null,
    sheet: '5',
    categoryId: categories.get('Медицина') ?? null,
    sourceId: sources.get('Закупівля') ?? null,
  });
  const radioId = await createCard({
    number: '1004',
    name: 'Радіостанція',
    unit: 'шт.',
    priceMinor: 630_000,
    bookId: books.get('Книга №2') ?? null,
    sheet: '8',
    categoryId: categories.get('Обладнання') ?? null,
    sourceId: sources.get('Благодійна допомога') ?? null,
  });
  const generatorId = await createCard({
    number: '1005',
    name: 'Генератор',
    unit: 'шт.',
    priceMinor: 2_450_000,
    bookId: books.get('Книга №1') ?? null,
    sheet: '21',
    categoryId: categories.get('Обладнання') ?? null,
    sourceId: sources.get('Закупівля') ?? null,
  });
  const laptopId = await createCard({
    number: '1006',
    name: 'Ноутбук',
    unit: 'шт.',
    priceMinor: 3_200_000,
    bookId: null,
    sheet: null,
    categoryId: null,
    sourceId: null,
  });

  const mainStorage: Holder = { locationId: mainStorageId, personId: null };
  const olenaStorage: Holder = { locationId: mainStorageId, personId: olenaId };
  const andriiMedical: Holder = { locationId: medicalPointId, personId: andriiId };
  const andriiClassroom: Holder = { locationId: classroomId, personId: andriiId };
  const classroomStorage: Holder = { locationId: classroomId, personId: null };

  async function post(movement: {
    mechanism: string;
    date: string;
    cardId: string;
    quantity: number;
    source: Holder | null;
    destination: Holder | null;
  }): Promise<void> {
    unwrap(
      await operations.post({
        operationTypeId: typeIds.get(movement.mechanism) ?? '',
        state: 'POSTED',
        operationDate: movement.date,
        note: null,
        documentId: null,
        source: movement.source,
        destination: movement.destination,
        lines: [
          {
            inventoryItemId: movement.cardId,
            quantityMilli: movement.quantity * QUANTITY_UNIT,
            servedSince: null,
          },
        ],
      }),
      `${movement.mechanism} ${movement.cardId}`,
    );
  }
  const receive = (cardId: string, quantity: number, destination: Holder) =>
    post({ mechanism: 'Надходження', date: weekAgo, cardId, quantity, source: null, destination });
  const commission = (cardId: string, quantity: number, holder: Holder, date: string) =>
    post({
      mechanism: 'Введення в експлуатацію',
      date,
      cardId,
      quantity,
      source: holder,
      destination: holder,
    });

  await receive(vestId, 20, olenaStorage);
  await receive(vestId, 5, mainStorage);
  await commission(vestId, 10, olenaStorage, weekAgo);
  await commission(vestId, 10, olenaStorage, today);
  await receive(helmetId, 20, mainStorage);
  await receive(medkitId, 12, andriiMedical);
  await commission(medkitId, 8, andriiMedical, today);
  await receive(radioId, 8, andriiClassroom);
  await receive(generatorId, 2, classroomStorage);
  await receive(laptopId, 4, olenaStorage);

  unwrap(
    await operations.post({
      operationTypeId: typeIds.get('Видача') ?? '',
      state: 'DRAFT',
      operationDate: today,
      note: 'Чернетка переміщення до навчального класу',
      documentId: null,
      source: mainStorage,
      destination: classroomStorage,
      lines: [
        {
          inventoryItemId: helmetId,
          quantityMilli: 2 * QUANTITY_UNIT,
          servedSince: null,
        },
      ],
    }),
    'draft transfer',
  );
}
