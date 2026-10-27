import type BetterSqlite3 from 'better-sqlite3';
import type { ExcelImportReader, ImportWriter } from '../../../application/excel-import/ports';
import type { StorageFailure } from '../../../application/storage-failure';
import type { ReferenceField } from '../../../domain/excel-import/import-fields';
import type {
  HolderBalance,
  RegistryCard,
  StatementCatalog,
} from '../../../domain/excel-import/statement-matching';
import type { Result } from '../../../domain/result';
import type { ReferenceKind } from '../../../shared/references/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';
import type { SqliteReferenceStore } from '../references/sqlite-reference-store';

const referenceTables: Readonly<Record<ReferenceField, string>> = {
  LOCATION: 'locations',
  PERSON: 'responsible_people',
  BOOK: 'accounting_books',
  CATEGORY: 'inventory_categories',
  SOURCE: 'inventory_sources',
};

const referenceKinds: Readonly<Record<ReferenceField, ReferenceKind>> = {
  LOCATION: 'LOCATION',
  PERSON: 'RESPONSIBLE_PERSON',
  BOOK: 'ACCOUNTING_BOOK',
  CATEGORY: 'INVENTORY_CATEGORY',
  SOURCE: 'INVENTORY_SOURCE',
};

type CardRow = Omit<RegistryCard, 'isActive' | 'origin' | 'firstRow'> & { isActive: number };
type ReferenceRow = { id: string; name: string; isActive: number };

function readReferences(database: BetterSqlite3.Database, field: ReferenceField) {
  const rows = database
    .prepare(
      `SELECT id, name, is_active AS isActive FROM ${referenceTables[field]} ORDER BY name, id`,
    )
    .all() as ReferenceRow[];
  return rows.map((row) => ({ id: row.id, name: row.name, isActive: row.isActive === 1 }));
}

/**
 * The registry as a statement is compared with it: every card with the attributes an import may
 * fill, each holder's stock with the part
 * in storage (the share without a service date) split out, and the four reference books. Holders
 * whose stock is zero are left out. Reads only, so it serves the screens and the transaction of
 * `commit` alike.
 */
export function readImportCatalog(database: BetterSqlite3.Database): StatementCatalog {
  const cards = (
    database
      .prepare(
        `SELECT id, nomenclature_number AS nomenclatureNumber,
                inventory_number AS inventoryNumber, name, unit,
                unit_price_minor AS unitPriceMinor, is_active AS isActive,
                sheet, book_id AS bookId,
                (SELECT category_id FROM inventory_item_categories
                  WHERE inventory_item_id = inventory_items.id) AS categoryId,
                (SELECT source_id FROM inventory_item_sources
                  WHERE inventory_item_id = inventory_items.id) AS sourceId
         FROM inventory_items ORDER BY nomenclature_number`,
      )
      .all() as CardRow[]
  ).map((row): RegistryCard => ({
    ...row,
    isActive: row.isActive === 1,
    origin: 'REGISTRY',
    firstRow: null,
  }));
  const holders = database
    .prepare(
      `SELECT inventory_item_id AS cardId, location_id AS locationId,
              responsible_person_id AS personId,
              SUM(quantity_milli) AS quantityMilli,
              SUM(CASE WHEN served_since IS NULL THEN quantity_milli ELSE 0 END) AS storageQuantityMilli
       FROM balances
       GROUP BY inventory_item_id, location_id, responsible_person_id
       HAVING SUM(quantity_milli) > 0`,
    )
    .all() as HolderBalance[];
  return {
    cards,
    holders,
    references: {
      LOCATION: readReferences(database, 'LOCATION'),
      PERSON: readReferences(database, 'PERSON'),
      BOOK: readReferences(database, 'BOOK'),
      CATEGORY: readReferences(database, 'CATEGORY'),
      SOURCE: readReferences(database, 'SOURCE'),
    },
  };
}

/** The catalog read for screens: a SQLite error becomes `StorageFailure`. */
export class SqliteExcelImportReader implements ExcelImportReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public readCatalog(): Result<StatementCatalog, StorageFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => readImportCatalog(this.sqlite),
    });
  }
}

/** The writes of `commit`, in its transaction; reference rows go through the Tier 3 store. */
export class SqliteExcelImportWriter implements ImportWriter<BetterSqlite3.Database> {
  public constructor(private readonly references: SqliteReferenceStore) {}

  public readCatalog(transaction: BetterSqlite3.Database): StatementCatalog {
    return readImportCatalog(transaction);
  }

  public insertReference(
    transaction: BetterSqlite3.Database,
    input: { readonly field: ReferenceField; readonly name: string },
  ): string {
    return this.references.insert(transaction, {
      kind: referenceKinds[input.field],
      name: input.name,
    }).id;
  }
}
