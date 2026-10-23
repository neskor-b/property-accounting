import { aggregateHomeBalances, type HomeBalanceRow } from './aggregate-home-balances';
import type BetterSqlite3 from 'better-sqlite3';
import { allocateLineValue, type LineValueHolder } from '../../../domain/inventory/inventory';
import {
  readCatalogOrFailure,
  readOrStorageFailure,
  CatalogValueOverflowError,
} from '../read-or-storage-failure';
import type { Result } from '../../../domain/result';
import type { HomeFailure } from '../../../application/home/failures';
import type { HomeReader } from '../../../application/home/ports';
import type {
  HomeOverviewDto,
  HomeRemindersDto,
  HomeRecentOperationDto,
  ConfigurationCountsDto,
  HomeDashboardContentDto,
  HomeDocumentReminderDto,
  HomeLocationDistributionDto,
  HomeOperationReminderDto,
  HomeReminderGroupDto,
  HomeValueDistributionDto,
} from '../../../shared/home/contract';

type BalanceRow = {
  readonly inventoryItemId: string;
  readonly unitPriceMinor: number;
  readonly locationId: string;
  readonly locationName: string;
  readonly personId: string | null;
  readonly personName: string | null;
  readonly quantityMilli: number;
};

type DocumentReminderRow = HomeDocumentReminderDto & {
  readonly totalCount: number;
};

type OperationReminderRow = HomeOperationReminderDto & {
  readonly totalCount: number;
};

type OperationTypeRow = HomeDashboardContentDto['quickActions'][number];

function addSafe(total: bigint, next: number): bigint {
  if (!Number.isSafeInteger(next)) {
    throw new CatalogValueOverflowError();
  }
  const result = total + BigInt(next);
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new CatalogValueOverflowError();
  }
  return result;
}

function distributionComparator(
  left: HomeValueDistributionDto,
  right: HomeValueDistributionDto,
): number {
  if (left.valueMinor !== right.valueMinor) {
    return right.valueMinor - left.valueMinor;
  }
  const nameOrder = left.name.localeCompare(right.name, 'uk-UA');
  return nameOrder !== 0
    ? nameOrder
    : (left.referenceId ?? '').localeCompare(right.referenceId ?? '');
}

function mapDocumentReminder(row: DocumentReminderRow): HomeDocumentReminderDto {
  return {
    documentId: row.documentId,
    documentTypeName: row.documentTypeName,
    number: row.number,
    documentDate: row.documentDate,
    statusName: row.statusName,
  };
}

function mapOperationReminder(row: OperationReminderRow): HomeOperationReminderDto {
  return {
    operationId: row.operationId,
    operationTypeName: row.operationTypeName,
    operationDate: row.operationDate,
    documentNumber: row.documentNumber,
    documentTypeName: row.documentTypeName,
  };
}

/** Reads home summaries and reminders; persistence refusals are values, defects propagate. */
export class SqliteHomeReader implements HomeReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public async getDashboardContent(): Promise<Result<HomeDashboardContentDto, HomeFailure>> {
    return readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => {
        const balanceRows = this.readPositiveBalances();
        const overview = this.buildOverview(balanceRows);
        return {
          summary: overview.summary,
          valueByLocation: overview.valueByLocation,
          valueByResponsiblePerson: overview.valueByResponsiblePerson,
          reminders: this.readReminders(),
          quickActions: this.readQuickActions(),
        };
      },
    });
  }

  /** Reads reminder categories without touching balances or journal health. */
  public async getReminders(): Promise<Result<HomeRemindersDto, HomeFailure>> {
    return readOrStorageFailure({ sqlite: this.sqlite, read: () => this.readReminders() });
  }

  /** Reads the latest ten entries with linked document identities in one query. */
  public async getRecentOperations(): Promise<
    Result<readonly HomeRecentOperationDto[], HomeFailure>
  > {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () =>
        this.sqlite
          .prepare(
            `
        SELECT operations.id AS operationId, operation_types.name AS operationTypeName,
          operations.operation_date AS operationDate, operations.created_at AS createdAt,
          operations.state, operations.document_id AS documentId,
          documents.number AS documentNumber, document_types.name AS documentTypeName
        FROM operations
        JOIN operation_types ON operation_types.id = operations.operation_type_id
        LEFT JOIN documents ON documents.id = operations.document_id
        LEFT JOIN document_types ON document_types.id = documents.document_type_id
        ORDER BY operations.created_at DESC, operations.id DESC LIMIT 10
      `,
          )
          .all() as HomeRecentOperationDto[],
    });
  }

  private readReminders(): HomeRemindersDto {
    return {
      unsignedDocuments: this.readDocumentReminders(`
            documents.is_signed = 0
          `),
      signedWithoutPostedOperation: this.readDocumentReminders(`
            documents.is_signed = 1
            AND document_types.causes_movement = 1
            AND NOT EXISTS (
              SELECT 1 FROM operations
              WHERE operations.document_id = documents.id
                AND operations.state = 'POSTED'
            )
          `),
      unfinishedDocuments: this.readDocumentReminders(`
            EXISTS (
              SELECT 1
              FROM document_type_statuses current_status
              WHERE current_status.document_type_id = documents.document_type_id
                AND current_status.status_id = documents.status_id
                AND current_status.is_final = 0
            )
          `),
      draftOperations: this.readOperationReminders(),
    };
  }

  /** Reads current balances independently of reminders and journal health. */
  public async getOverview(): Promise<Result<Omit<HomeOverviewDto, 'setupProgress'>, HomeFailure>> {
    return readCatalogOrFailure({
      sqlite: this.sqlite,
      read: () => {
        const rows = this.sqlite
          .prepare(
            `
          SELECT balances.inventory_item_id AS inventoryItemId,
            inventory_items.unit_price_minor AS unitPriceMinor,
            balances.location_id AS locationId, locations.name AS locationName,
            balances.responsible_person_id AS personId, responsible_people.name AS personName,
            balances.served_since AS servedSince, balances.quantity_milli AS quantityMilli,
            inventory_items.book_id AS bookId, accounting_books.name AS bookName,
            inventory_item_sources.source_id AS sourceId, inventory_sources.name AS sourceName,
            inventory_item_categories.category_id AS categoryId, inventory_categories.name AS categoryName
          FROM balances
          JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
          JOIN locations ON locations.id = balances.location_id
          LEFT JOIN responsible_people ON responsible_people.id = balances.responsible_person_id
          LEFT JOIN accounting_books ON accounting_books.id = inventory_items.book_id
          LEFT JOIN inventory_item_sources ON inventory_item_sources.inventory_item_id = inventory_items.id
          LEFT JOIN inventory_sources ON inventory_sources.id = inventory_item_sources.source_id
          LEFT JOIN inventory_item_categories ON inventory_item_categories.inventory_item_id = inventory_items.id
          LEFT JOIN inventory_categories ON inventory_categories.id = inventory_item_categories.category_id
          WHERE balances.quantity_milli > 0
          ORDER BY locations.name, responsible_people.name, balances.location_id, balances.served_since
        `,
          )
          .all() as HomeBalanceRow[];
        return { ...aggregateHomeBalances(rows), quickActions: this.readQuickActions() };
      },
    });
  }

  public async getConfigurationCounts(): Promise<Result<ConfigurationCountsDto, HomeFailure>> {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        return this.sqlite
          .prepare(
            `
        SELECT
          (SELECT COUNT(*) FROM statuses WHERE is_active = 1) AS activeStatusCount,
          (SELECT COUNT(*) FROM document_types WHERE is_active = 1) AS activeDocumentTypeCount,
          (SELECT COUNT(*) FROM operation_types WHERE is_active = 1) AS activeOperationTypeCount,
          (SELECT COUNT(*) FROM locations WHERE is_active = 1) AS activeLocationCount
      `,
          )
          .get() as ConfigurationCountsDto;
      },
    });
  }

  private readPositiveBalances(): BalanceRow[] {
    return this.sqlite
      .prepare(
        `
      SELECT
        balances.inventory_item_id AS inventoryItemId,
        inventory_items.unit_price_minor AS unitPriceMinor,
        balances.location_id AS locationId,
        locations.name AS locationName,
        balances.responsible_person_id AS personId,
        responsible_people.name AS personName,
        balances.quantity_milli AS quantityMilli
      FROM balances
      JOIN inventory_items ON inventory_items.id = balances.inventory_item_id
      JOIN locations ON locations.id = balances.location_id
      LEFT JOIN responsible_people
        ON responsible_people.id = balances.responsible_person_id
      WHERE balances.quantity_milli > 0
    `,
      )
      .all() as BalanceRow[];
  }

  private buildOverview(rows: readonly BalanceRow[]): {
    readonly summary: HomeDashboardContentDto['summary'];
    readonly valueByLocation: readonly HomeLocationDistributionDto[];
    readonly valueByResponsiblePerson: readonly HomeValueDistributionDto[];
  } {
    const byInventory = new Map<string, { price: number; holders: LineValueHolder[] }>();
    const namesByHolder = new Map<string, { id: string | null; name: string }>();
    const locationValues = new Map<string, HomeValueDistributionDto>();
    const personValues = new Map<string, HomeValueDistributionDto>();
    const peopleByLocation = new Map<string, Map<string, HomeValueDistributionDto>>();
    const positionIdsByLocation = new Map<string, Set<string>>();
    const positionIdsByPerson = new Map<string, Set<string>>();
    const positionIdsByLocationPerson = new Map<string, Set<string>>();
    const positionIds = new Set<string>();
    const locationIds = new Set<string>();
    const personIds = new Set<string>();

    for (const row of rows) {
      let item = byInventory.get(row.inventoryItemId);
      if (!item) {
        item = { price: row.unitPriceMinor, holders: [] };
        byInventory.set(row.inventoryItemId, item);
      }
      item.holders.push({
        locationId: row.locationId,
        personId: row.personId,
        quantityMilli: row.quantityMilli,
      });
      positionIds.add(row.inventoryItemId);
      locationIds.add(row.locationId);
      if (row.personId !== null) {
        personIds.add(row.personId);
      }
      namesByHolder.set(`location:${row.locationId}`, {
        id: row.locationId,
        name: row.locationName,
      });
      namesByHolder.set(`person:${row.personId ?? ''}`, {
        id: row.personId,
        name: row.personName ?? 'Не закріплено',
      });
    }

    let totalValueMinor = 0n;
    for (const [inventoryItemId, item] of byInventory.entries()) {
      const allocation = allocateLineValue({ unitPriceMinor: item.price, holders: item.holders });
      if (!allocation.ok) {
        throw new CatalogValueOverflowError();
      }
      for (const holder of allocation.value) {
        totalValueMinor = addSafe(totalValueMinor, holder.valueMinor);
        const locationName =
          namesByHolder.get(`location:${holder.locationId}`)?.name ?? holder.locationId;
        const location = locationValues.get(holder.locationId);
        locationValues.set(holder.locationId, {
          referenceId: holder.locationId,
          name: locationName,
          valueMinor: (location?.valueMinor ?? 0) + holder.valueMinor,
          positionCount: location?.positionCount ?? 0,
        });
        const locationPositions = positionIdsByLocation.get(holder.locationId) ?? new Set<string>();
        locationPositions.add(inventoryItemId);
        positionIdsByLocation.set(holder.locationId, locationPositions);
        let locationPeople = peopleByLocation.get(holder.locationId);
        if (!locationPeople) {
          locationPeople = new Map();
          peopleByLocation.set(holder.locationId, locationPeople);
        }
        const personKey = holder.personId ?? '';
        const personName = namesByHolder.get(`person:${personKey}`)?.name ?? 'Не закріплено';
        const person = personValues.get(personKey);
        personValues.set(personKey, {
          referenceId: holder.personId,
          name: personName,
          valueMinor: (person?.valueMinor ?? 0) + holder.valueMinor,
          positionCount: person?.positionCount ?? 0,
        });
        const personPositions = positionIdsByPerson.get(personKey) ?? new Set<string>();
        personPositions.add(inventoryItemId);
        positionIdsByPerson.set(personKey, personPositions);
        const locationPerson = locationPeople.get(personKey);
        locationPeople.set(personKey, {
          referenceId: holder.personId,
          name: personName,
          valueMinor: (locationPerson?.valueMinor ?? 0) + holder.valueMinor,
          positionCount: locationPerson?.positionCount ?? 0,
        });
        const locationPersonKey = `${holder.locationId}:${personKey}`;
        const locationPersonPositions =
          positionIdsByLocationPerson.get(locationPersonKey) ?? new Set<string>();
        locationPersonPositions.add(inventoryItemId);
        positionIdsByLocationPerson.set(locationPersonKey, locationPersonPositions);
      }
    }

    const valueByLocation = [...locationValues.values()]
      .map((location) => ({
        ...location,
        positionCount: positionIdsByLocation.get(location.referenceId ?? '')?.size ?? 0,
        children: [...(peopleByLocation.get(location.referenceId ?? '')?.entries() ?? [])]
          .map(([personKey, person]) => ({
            ...person,
            positionCount:
              positionIdsByLocationPerson.get(`${location.referenceId ?? ''}:${personKey}`)?.size ??
              0,
          }))
          .sort(distributionComparator),
      }))
      .sort(distributionComparator);
    const valueByResponsiblePerson = [...personValues.values()]
      .map((person) => ({
        ...person,
        positionCount: positionIdsByPerson.get(person.referenceId ?? '')?.size ?? 0,
      }))
      .sort(distributionComparator);
    return {
      summary: {
        positionCount: positionIds.size,
        totalValueMinor: Number(totalValueMinor),
        locationCount: locationIds.size,
        responsiblePersonCount: personIds.size,
      },
      valueByLocation,
      valueByResponsiblePerson,
    };
  }

  private readDocumentReminders(predicate: string): HomeReminderGroupDto<HomeDocumentReminderDto> {
    const rows = this.sqlite
      .prepare(
        `
      SELECT
        documents.id AS documentId,
        document_types.name AS documentTypeName,
        documents.number,
        documents.document_date AS documentDate,
        statuses.name AS statusName,
        COUNT(*) OVER() AS totalCount
      FROM documents
      JOIN document_types ON document_types.id = documents.document_type_id
      JOIN statuses ON statuses.id = documents.status_id
      WHERE ${predicate}
      ORDER BY documents.created_at DESC, documents.id DESC
      LIMIT 5
    `,
      )
      .all() as DocumentReminderRow[];
    return {
      totalCount: rows[0]?.totalCount ?? 0,
      items: rows.map(mapDocumentReminder),
    };
  }

  private readOperationReminders(): HomeReminderGroupDto<HomeOperationReminderDto> {
    const rows = this.sqlite
      .prepare(
        `
      SELECT
        operations.id AS operationId,
        operation_types.name AS operationTypeName,
        operations.operation_date AS operationDate,
        documents.number AS documentNumber,
        document_types.name AS documentTypeName,
        COUNT(*) OVER() AS totalCount
      FROM operations
      JOIN operation_types ON operation_types.id = operations.operation_type_id
      LEFT JOIN documents ON documents.id = operations.document_id
      LEFT JOIN document_types ON document_types.id = documents.document_type_id
      WHERE operations.state = 'DRAFT'
      ORDER BY operations.created_at DESC, operations.id DESC
      LIMIT 5
    `,
      )
      .all() as OperationReminderRow[];
    return {
      totalCount: rows[0]?.totalCount ?? 0,
      items: rows.map(mapOperationReminder),
    };
  }

  private readQuickActions(): readonly OperationTypeRow[] {
    return this.sqlite
      .prepare(
        `
      SELECT id AS operationTypeId, name, primitive
      FROM operation_types
      WHERE is_active = 1
      ORDER BY primitive, name, id
    `,
      )
      .all() as OperationTypeRow[];
  }
}
