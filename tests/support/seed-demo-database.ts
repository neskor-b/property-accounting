import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type BetterSqlite3 from 'better-sqlite3';
import { ManageDocumentTypes } from '../../src/application/use-cases/documents/manage-document-types';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { ManageOperationTypes } from '../../src/application/use-cases/operations/manage-operation-types';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { ManageReferences } from '../../src/application/use-cases/references/manage-references';
import { ManageResponsiblePeople } from '../../src/application/use-cases/responsible-people/manage-responsible-people';
import { addCalendarDays } from '../../src/domain/calendar-date';
import type { Holder } from '../../src/domain/inventory';
import type { MovementPrimitive } from '../../src/domain/movement';
import type { Result } from '../../src/domain/result';
import { openDatabase } from '../../src/infrastructure/database/connection';
import { SCHEMA_STAMP } from '../../src/infrastructure/database/create-schema';
import { encodeBackupContainer } from '../../src/infrastructure/backup/backup-container';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteLocationAssignmentRepository } from '../../src/infrastructure/database/sqlite-location-assignment-repository';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { SqliteResponsiblePeopleQueries } from '../../src/infrastructure/database/sqlite-responsible-people-queries';
import { SqliteResponsiblePersonRepository } from '../../src/infrastructure/database/sqlite-responsible-person-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { createManageInventory } from './create-manage-inventory';
import { SqliteReferenceRepository } from '../../src/infrastructure/database/sqlite-catalog-repositories';

/** A failed use case in a seed is a defect of the seed itself, so it stops the run with the stable code. */
function unwrap<Value>(result: Result<Value, { code: string }>, step: string): Value {
  if (!result.ok) throw new Error(`${step}: ${result.error.code}`);
  return result.value;
}

const QUANTITY_UNIT = 1000;
const HUNDRED_HRYVNIAS_MINOR = 10_000;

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
  const references = new ManageReferences(new SqliteReferenceRepository(sqlite));
  const transactions = new SqliteTransactionRunner(sqlite);
  const people = new ManageResponsiblePeople(
    transactions,
    new SqliteResponsiblePersonRepository(),
    new SqliteLocationAssignmentRepository(),
    new SqliteResponsiblePeopleQueries(sqlite),
    randomUUID,
  );
  const documentTypes = new ManageDocumentTypes(new SqliteDocumentTypeRepository(sqlite));
  const operationTypes = new ManageOperationTypes(new SqliteOperationTypeRepository(sqlite));
  const operations = new PostOperation(
    new SqliteOperationRepository(sqlite),
    new SqliteOperationTypeRepository(sqlite),
    new SqliteDocumentTypeRepository(sqlite),
    { createId: randomUUID, today: () => today },
  );
  const inventory: ManageInventory<BetterSqlite3.Database> = createManageInventory(sqlite);

  const storageId = unwrap(await references.create('LOCATION', 'Склад'), 'location').id;
  const unitId = unwrap(await references.create('LOCATION', 'Підрозділ А'), 'location').id;
  const petroId = unwrap(
    await people.create({
      name: 'Петро',
      gender: null,
      attributeValues: [],
      locationIds: [unitId],
    }),
    'person',
  ).id;
  const ivanId = unwrap(
    await people.create({ name: 'Іван', gender: null, attributeValues: [], locationIds: [unitId] }),
    'person',
  ).id;
  const categories = new Map<string, string>();
  for (const name of ['I', 'II', 'III']) {
    categories.set(
      name,
      unwrap(await references.create('INVENTORY_CATEGORY', name), 'category').id,
    );
  }

  unwrap(
    documentTypes.create({
      name: 'Акт',
      causesMovement: true,
      requirements: {
        requiresNumber: false,
        requiresDocumentDate: false,
        requiresRegister: false,
        requiresRegisterEntryNumber: false,
      },
    }),
    'document type',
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
        operationTypes.create({ name, primitive, basisDocumentRequired: false }),
        'operation type',
      ).id,
    );
  }

  async function createCard(card: {
    number: string;
    name: string;
    categoryId: string | null;
  }): Promise<string> {
    return unwrap(
      await inventory.create({
        inventoryNumber: card.number,
        name: card.name,
        unit: 'шт.',
        unitPriceMinor: HUNDRED_HRYVNIAS_MINOR,
        bookId: null,
        sheet: null,
        categoryId: card.categoryId,
        attachedDocumentId: null,
      }),
      `card ${card.number}`,
    ).id;
  }
  const vestId = await createCard({
    number: '1001',
    name: 'Бронежилет',
    categoryId: categories.get('II') ?? null,
  });
  const helmetId = await createCard({
    number: '1002',
    name: 'Шолом',
    categoryId: categories.get('I') ?? null,
  });
  const medkitId = await createCard({ number: '1003', name: 'Аптечка', categoryId: null });

  const storage: Holder = { locationId: storageId, personId: null };
  const petro: Holder = { locationId: unitId, personId: petroId };
  const ivan: Holder = { locationId: unitId, personId: ivanId };

  async function post(movement: {
    mechanism: string;
    date: string;
    cardId: string;
    quantity: number;
    source: Holder | null;
    destination: Holder | null;
  }): Promise<void> {
    unwrap(
      await operations.execute({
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

  await receive(vestId, 20, petro);
  await receive(vestId, 5, storage);
  await commission(vestId, 10, petro, weekAgo);
  await commission(vestId, 10, petro, today);
  await receive(helmetId, 20, storage);
  await receive(medkitId, 12, ivan);
  await commission(medkitId, 12, ivan, today);
}
