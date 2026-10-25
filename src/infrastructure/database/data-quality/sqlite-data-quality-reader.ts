import type BetterSqlite3 from 'better-sqlite3';
import type { DataQualityFailure } from '../../../application/data-quality/failures';
import type { DataQualityReader } from '../../../application/data-quality/ports';
import { groupSimilarNames } from '../../../domain/data-quality/similar-names';
import type { Result } from '../../../domain/result';
import type {
  DataQualityCardDto,
  DataQualityGroupDto,
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../shared/data-quality/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';

type CardRow = {
  readonly inventoryItemId: string;
  readonly inventoryNumber: string;
  readonly name: string;
};
type NamedRow = { readonly id: string; readonly name: string };

const cardSelect = `
  SELECT inventory_items.id AS inventoryItemId,
         inventory_items.inventory_number AS inventoryNumber,
         inventory_items.name AS name
  FROM inventory_items`;

/** The unused-record query of each catalog that has no page of its own. */
const unusedReferenceQueries = {
  ACCOUNTING_BOOK: `SELECT id, name FROM accounting_books
    WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM inventory_items WHERE inventory_items.book_id = accounting_books.id)`,
  INVENTORY_CATEGORY: `SELECT id, name FROM inventory_categories
    WHERE is_active = 1
      AND NOT EXISTS (
        SELECT 1 FROM inventory_item_categories
        WHERE inventory_item_categories.category_id = inventory_categories.id)`,
  DOCUMENT_REGISTER: `SELECT id, name FROM document_registers
    WHERE is_active = 1
      AND NOT EXISTS (SELECT 1 FROM documents WHERE documents.register_id = document_registers.id)`,
  // A document's status is always a row of its type's route, so "in no route" also means "on no
  // document".
  STATUS: `SELECT id, name FROM statuses
    WHERE is_active = 1
      AND NOT EXISTS (
        SELECT 1 FROM document_type_statuses
        WHERE document_type_statuses.status_id = statuses.id)`,
} as const satisfies Record<UnusedReferenceKind, string>;

const byName = (left: { readonly name: string }, right: { readonly name: string }): number =>
  left.name.localeCompare(right.name, 'uk');

const toCard = (row: CardRow): DataQualityCardDto => ({ kind: 'CARD', ...row });

/**
 * SQLite `DataQualityReader`: seven read-only checks over active cards and active catalog records.
 * It writes nothing and opens no transaction; a storage error becomes `StorageFailure`.
 */
export class SqliteDataQualityReader implements DataQualityReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public groups(): Result<readonly DataQualityGroupDto[], DataQualityFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: (): readonly DataQualityGroupDto[] => [
        { code: 'CARD_WITHOUT_ACCOUNTING_BOOK', items: this.cardsWithoutAccountingBook() },
        { code: 'CARD_WITHOUT_CATEGORY', items: this.cardsWithoutCategory() },
        { code: 'CARD_WITHOUT_SOURCE', items: this.cardsWithoutSource() },
        { code: 'CARD_WITHOUT_PRICE', items: this.cardsWithoutPrice() },
        { code: 'SIMILAR_CARD_NAMES', clusters: this.similarNameClusters() },
        { code: 'PERSON_WITHOUT_BALANCE', items: this.peopleWithoutBalance() },
        { code: 'UNUSED_REFERENCE', items: this.unusedReferences() },
      ],
    });
  }

  private cardsWithoutAccountingBook(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1 AND inventory_items.book_id IS NULL
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private cardsWithoutCategory(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1
             AND NOT EXISTS (
               SELECT 1 FROM inventory_item_categories
               WHERE inventory_item_categories.inventory_item_id = inventory_items.id)
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private cardsWithoutSource(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1
             AND NOT EXISTS (
               SELECT 1 FROM inventory_item_sources
               WHERE inventory_item_sources.inventory_item_id = inventory_items.id)
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private cardsWithoutPrice(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1 AND inventory_items.unit_price_minor = 0
           ORDER BY inventory_items.inventory_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private similarNameClusters(): (readonly DataQualityCardDto[])[] {
    const rows = this.sqlite
      .prepare(`${cardSelect} WHERE inventory_items.is_active = 1`)
      .all() as CardRow[];
    return groupSimilarNames(
      rows.map((row) => ({
        id: row.inventoryItemId,
        inventoryNumber: row.inventoryNumber,
        name: row.name,
      })),
    ).map((group) =>
      group.cards.map((member): DataQualityCardDto => ({
        kind: 'CARD',
        inventoryItemId: member.id,
        inventoryNumber: member.inventoryNumber,
        name: member.name,
      })),
    );
  }

  private peopleWithoutBalance(): DataQualityTargetDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT responsible_people.id AS id, responsible_people.name AS name
         FROM responsible_people
         WHERE responsible_people.is_active = 1
           AND NOT EXISTS (
             SELECT 1 FROM balances
             WHERE balances.responsible_person_id = responsible_people.id
               AND balances.quantity_milli > 0)`,
      )
      .all() as NamedRow[];
    return rows.sort(byName).map((row) => ({ kind: 'PERSON', personId: row.id, name: row.name }));
  }

  /** Books, categories, places, registers, statuses: the order the settings tabs list them. */
  private unusedReferences(): DataQualityTargetDto[] {
    return [
      ...this.unusedCatalogRecords('ACCOUNTING_BOOK'),
      ...this.unusedCatalogRecords('INVENTORY_CATEGORY'),
      ...this.unusedLocations(),
      ...this.unusedCatalogRecords('DOCUMENT_REGISTER'),
      ...this.unusedCatalogRecords('STATUS'),
    ];
  }

  private unusedCatalogRecords(kind: UnusedReferenceKind): DataQualityTargetDto[] {
    return (this.sqlite.prepare(unusedReferenceQueries[kind]).all() as NamedRow[])
      .sort(byName)
      .map((row): DataQualityTargetDto => ({
        kind: 'REFERENCE',
        referenceKind: kind,
        name: row.name,
      }));
  }

  /** A place is in use by a positive balance, any operation (a draft too) or a pinned person. */
  private unusedLocations(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `SELECT locations.id AS id, locations.name AS name
           FROM locations
           WHERE locations.is_active = 1
             AND NOT EXISTS (
               SELECT 1 FROM balances
               WHERE balances.location_id = locations.id AND balances.quantity_milli > 0)
             AND NOT EXISTS (
               SELECT 1 FROM operations
               WHERE operations.source_location_id = locations.id
                  OR operations.destination_location_id = locations.id)
             AND NOT EXISTS (
               SELECT 1 FROM location_person_assignments
               WHERE location_person_assignments.location_id = locations.id)`,
        )
        .all() as NamedRow[]
    )
      .sort(byName)
      .map((row): DataQualityTargetDto => ({
        kind: 'LOCATION',
        locationId: row.id,
        name: row.name,
      }));
  }
}
