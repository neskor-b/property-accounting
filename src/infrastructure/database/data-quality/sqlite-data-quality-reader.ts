import type BetterSqlite3 from 'better-sqlite3';
import type { DataQualityFailure } from '../../../application/data-quality/failures';
import type { DataQualityReader } from '../../../application/data-quality/ports';
import { groupSimilarNames } from '../../../domain/data-quality/similar-names';
import type { Result } from '../../../domain/result';
import type { ReferenceKind } from '../../../shared/references/contract';
import type {
  DataQualityCardDto,
  DataQualityGroupDto,
  DataQualityTargetDto,
  UnusedReferenceKind,
} from '../../../shared/data-quality/contract';
import { readOrStorageFailure } from '../read-or-storage-failure';
import { referenceTables } from '../references/reference-foreign-keys';
import type { SqliteReferenceUsageReader } from '../references/sqlite-reference-usage-reader';

type CardRow = {
  readonly inventoryItemId: string;
  readonly nomenclatureNumber: string;
  readonly name: string;
};
type NamedRow = { readonly id: string; readonly name: string };

const cardSelect = `
  SELECT inventory_items.id AS inventoryItemId,
         inventory_items.nomenclature_number AS nomenclatureNumber,
         inventory_items.name AS name
  FROM inventory_items`;

const byName = (left: { readonly name: string }, right: { readonly name: string }): number =>
  left.name.localeCompare(right.name, 'uk');

const toCard = (row: CardRow): DataQualityCardDto => ({ kind: 'CARD', ...row });

/**
 * SQLite `DataQualityReader`: read-only checks over active cards and active catalog records.
 * "Unused catalog record" is whatever `SqliteReferenceUsageReader` says, the same definition the
 * settings screen and record deletion use.
 * It writes nothing and opens no transaction; a storage error becomes `StorageFailure`.
 */
export class SqliteDataQualityReader implements DataQualityReader {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly referenceUsage: Pick<SqliteReferenceUsageReader, 'usedIds'>,
  ) {}

  public groups(): Result<readonly DataQualityGroupDto[], DataQualityFailure> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: (): readonly DataQualityGroupDto[] => [
        {
          code: 'CARD_WITHOUT_INVENTORY_NUMBER',
          items: this.cardsWithoutNumber('inventory_number'),
        },
        {
          code: 'CARD_WITHOUT_NOMENCLATURE_NUMBER',
          items: this.cardsWithoutNumber('nomenclature_number'),
        },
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

  private cardsWithoutNumber(
    column: 'inventory_number' | 'nomenclature_number',
  ): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1
             AND (inventory_items.${column} IS NULL OR trim(inventory_items.${column}) = '')
           ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
        )
        .all() as CardRow[]
    ).map(toCard);
  }

  private cardsWithoutAccountingBook(): DataQualityTargetDto[] {
    return (
      this.sqlite
        .prepare(
          `${cardSelect}
           WHERE inventory_items.is_active = 1 AND inventory_items.book_id IS NULL
           ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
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
           ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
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
           ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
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
           ORDER BY inventory_items.nomenclature_number, inventory_items.id`,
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
        nomenclatureNumber: row.nomenclatureNumber,
        name: row.name,
      })),
    ).map((group) =>
      group.cards.map((member): DataQualityCardDto => ({
        kind: 'CARD',
        inventoryItemId: member.id,
        nomenclatureNumber: member.nomenclatureNumber,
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

  /** Active records of `kind` that `referenceUsage` does not report as used, by name. */
  private unusedRecords(kind: ReferenceKind): readonly NamedRow[] {
    const used = this.referenceUsage.usedIds(kind);
    return (
      this.sqlite
        .prepare(`SELECT id, name FROM ${referenceTables[kind]} WHERE is_active = 1`)
        .all() as NamedRow[]
    )
      .filter((row) => !used.has(row.id))
      .sort(byName);
  }

  private unusedCatalogRecords(kind: UnusedReferenceKind): DataQualityTargetDto[] {
    return this.unusedRecords(kind).map((row): DataQualityTargetDto => ({
      kind: 'REFERENCE',
      referenceKind: kind,
      name: row.name,
    }));
  }

  private unusedLocations(): DataQualityTargetDto[] {
    return this.unusedRecords('LOCATION').map((row): DataQualityTargetDto => ({
      kind: 'LOCATION',
      locationId: row.id,
      name: row.name,
    }));
  }
}
