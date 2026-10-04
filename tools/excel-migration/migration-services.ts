import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { ManageDocuments } from '../../src/application/use-cases/documents/manage-documents';
import { ManageDocumentTypes } from '../../src/application/use-cases/documents/manage-document-types';
import { ManageInventory } from '../../src/application/use-cases/inventory/manage-inventory';
import { ManageOperationTypes } from '../../src/application/use-cases/operations/manage-operation-types';
import { PostOperation } from '../../src/application/use-cases/operations/post-operation';
import { ManageReferences } from '../../src/application/use-cases/references/manage-references';
import { ManageRecordTags } from '../../src/application/use-cases/tags/manage-record-tags';
import {
  SqliteDocumentRepository,
  SqliteInventoryRepository,
  SqliteReferenceRepository,
} from '../../src/infrastructure/database/sqlite-catalog-repositories';
import { SqliteInventoryCardWriter } from '../../src/infrastructure/database/sqlite-inventory-card-writer';
import { localCalendarDate } from '../../src/infrastructure/local-calendar-date';
import { SqliteDocumentTypeRepository } from '../../src/infrastructure/database/sqlite-document-type-repository';
import { SqliteOperationRepository } from '../../src/infrastructure/database/sqlite-operation-repository';
import { SqliteOperationTypeRepository } from '../../src/infrastructure/database/sqlite-operation-type-repository';
import { SqliteRecordTagRepository } from '../../src/infrastructure/database/sqlite-record-tag-repository';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';

export type MigrationServices = {
  readonly runAtomically: <Value>(work: () => Promise<Value>) => Promise<Value>;
  readonly references: ManageReferences;
  readonly documentTypes: ManageDocumentTypes;
  readonly operationTypes: ManageOperationTypes;
  readonly inventory: ManageInventory;
  readonly documents: ManageDocuments;
  readonly operations: PostOperation;
  readonly tags: ManageRecordTags;
};

async function runAtomically<Value>(
  sqlite: BetterSqlite3.Database,
  work: () => Promise<Value>,
): Promise<Value> {
  try {
    sqlite.exec('BEGIN IMMEDIATE');
  } catch {
    throw new Error('Не вдалося розпочати транзакцію наповнення бази');
  }

  try {
    const value = await work();
    sqlite.exec('COMMIT');
    return value;
  } catch (error) {
    if (sqlite.inTransaction) {
      try {
        sqlite.exec('ROLLBACK');
      } catch {
        throw new Error('Не вдалося відкотити транзакцію наповнення бази');
      }
    }
    throw error;
  }
}

/**
 * Другий композиційний корінь, поруч із `src/main/composition-root.ts`. Той
 * імпортує `electron` на рівні модуля й у Node-процесі недоступний; правил тут
 * не дублюється жодного — усе лишається в use cases.
 */
export function createMigrationServices(
  sqlite: BetterSqlite3.Database,
): MigrationServices {
  const referenceRepository = new SqliteReferenceRepository(sqlite);
  const documentTypeRepository = new SqliteDocumentTypeRepository(sqlite);
  const operationTypeRepository = new SqliteOperationTypeRepository(sqlite);
  const operationRepository = new SqliteOperationRepository(sqlite);

  return {
    runAtomically: (work) => runAtomically(sqlite, work),
    references: new ManageReferences(referenceRepository),
    documentTypes: new ManageDocumentTypes(documentTypeRepository),
    operationTypes: new ManageOperationTypes(operationTypeRepository),
    inventory: new ManageInventory(
      new SqliteTransactionRunner(sqlite),
      new SqliteInventoryCardWriter(),
      new SqliteInventoryRepository(sqlite),
      referenceRepository,
      { createId: randomUUID, now: () => new Date().toISOString(), today: localCalendarDate },
    ),
    documents: new ManageDocuments(
      new SqliteDocumentRepository(sqlite),
      documentTypeRepository,
      referenceRepository,
    ),
    operations: new PostOperation(
      operationRepository,
      operationTypeRepository,
      documentTypeRepository,
    ),
    tags: new ManageRecordTags(
      new SqliteTransactionRunner(sqlite),
      new SqliteRecordTagRepository(),
    ),
  };
}
