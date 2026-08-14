import { randomUUID } from 'node:crypto';
import type BetterSqlite3 from 'better-sqlite3';
import type {
  CreateInventoryInput,
  InventoryCardDto,
  InventoryDocumentDto,
  InventoryHolderDto,
  InventoryOperationDto,
  InventoryRepository,
  InventorySearch,
  InventorySummaryDto,
  InventoryError,
  Page,
  DocumentTypeStatusDto,
  ReferenceDto,
  ReferenceKind,
  ReferenceRepository,
  ReferenceError,
  DocumentCardDto,
  DocumentCatalogError,
  DocumentDto,
  DocumentRepository,
  DocumentSaveResult,
  DocumentSearch,
  LinkedOperationDto,
  LinkedOperationLineDto,
  LinkDocumentsInput,
  SetDocumentTypeStatusFinalityInput,
  UpdateInventoryInput,
} from '../../application/ports/catalog-repositories';
import { CatalogQueryError } from '../../application/ports/catalog-repositories';
import type { DocumentInput } from '../../domain/documents';
import { quantityScale } from '../../domain/quantity';
import { err, ok, type Result } from '../../domain/result';

type CatalogSystem = {
  readonly createId: () => string;
  readonly now: () => string;
};

type InventoryRow = Omit<InventorySummaryDto, 'isActive' | 'totalValueMinor'> & {
  readonly isActive: number;
};

type InventoryDocumentRow = InventoryDocumentDto & {
  readonly latestOperationCreatedAt: string;
};

type ReferenceRow = Omit<ReferenceDto, 'isActive'> & {
  readonly isActive: number;
};

const referenceTables: Record<ReferenceKind, string> = {
  LOCATION: 'locations',
  RESPONSIBLE_PERSON: 'responsible_people',
  DOCUMENT_TYPE: 'document_types',
  STATUS: 'statuses',
};

const defaultSystem: CatalogSystem = {
  createId: randomUUID,
  now: () => new Date().toISOString(),
};

function storageFailure(): {
  readonly code: 'STORAGE_FAILURE';
  readonly message: string;
} {
  return {
    code: 'STORAGE_FAILURE',
    message: 'Не вдалося виконати операцію з даними',
  };
}

function inventoryNotFound(inventoryId: string): InventoryError {
  return {
    code: 'CATALOG_RECORD_NOT_FOUND',
    message: 'Картку майна не знайдено',
    recordType: 'INVENTORY_ITEM',
    recordId: inventoryId,
  };
}

function activeInventoryNumberExists(): InventoryError {
  return {
    code: 'ACTIVE_INVENTORY_NUMBER_EXISTS',
    message: 'Активна картка з таким інвентарним номером уже існує',
  };
}

function isInventoryNumberConflict(error: unknown): boolean {
  return error instanceof Error &&
    error.message.includes(
      'UNIQUE constraint failed: inventory_items.inventory_number',
    );
}

const scale = BigInt(quantityScale);

/** Half-up rounding of a non-negative rational to the nearest kopiyka. */
function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function totalValueMinor(
  unitPriceMinor: number,
  totalQuantityMilli: number,
): number {
  const value = roundHalfUp(
    BigInt(unitPriceMinor) * BigInt(totalQuantityMilli),
    scale,
  );
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  return Number(value);
}

function addCatalogQuantity(total: number, next: number | null): number {
  if (next === null) {
    return total;
  }
  const sum = total + next;
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(next) ||
    !Number.isSafeInteger(sum)
  ) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  return sum;
}

function inventorySummary(row: InventoryRow): InventorySummaryDto {
  if (!Number.isSafeInteger(row.totalQuantityMilli)) {
    throw new Error('Catalog total exceeds the safe integer range');
  }
  return {
    ...row,
    isActive: row.isActive === 1,
    totalValueMinor: totalValueMinor(
      row.unitPriceMinor,
      row.totalQuantityMilli,
    ),
  };
}

export class SqliteInventoryRepository implements InventoryRepository {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {
    this.sqlite.function(
      'catalog_casefold',
      { deterministic: true },
      (value: unknown) => String(value).toLocaleLowerCase('uk-UA'),
    );
    this.sqlite.aggregate<number>('catalog_safe_sum', {
      deterministic: true,
      start: 0,
      step: addCatalogQuantity,
    });
  }

  public async search(
    query: InventorySearch,
  ): Promise<Page<InventorySummaryDto>> {
    try {
      const parameters: unknown[] = [];
      const clauses: string[] = [];
      if (!query.includeArchived) {
        clauses.push('inventory_items.is_active = 1');
      }
      if (query.query.length > 0) {
        clauses.push(`(
          inventory_items.inventory_number = ?
          OR catalog_casefold(inventory_items.name) LIKE catalog_casefold(?)
          OR inventory_items.book_number = ?
          OR inventory_items.sheet = ?
        )`);
        parameters.push(
          query.query,
          `%${query.query}%`,
          query.query,
          query.query,
        );
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const total = this.sqlite
        .prepare(`SELECT COUNT(*) AS count FROM inventory_items ${where}`)
        .get(...parameters) as { count: number };
      const rows = this.sqlite
        .prepare(
          `SELECT
             inventory_items.id,
             inventory_items.inventory_number AS inventoryNumber,
             inventory_items.name,
             inventory_items.unit,
             inventory_items.unit_price_minor AS unitPriceMinor,
             inventory_items.book_number AS bookNumber,
             inventory_items.sheet,
             inventory_items.is_active AS isActive,
             inventory_items.created_at AS createdAt,
             inventory_items.updated_at AS updatedAt,
             catalog_safe_sum(balances.quantity_milli) AS totalQuantityMilli
           FROM inventory_items
           LEFT JOIN balances
             ON balances.inventory_item_id = inventory_items.id
           ${where}
           GROUP BY inventory_items.id
           ORDER BY inventory_items.inventory_number, inventory_items.id
           LIMIT ? OFFSET ?`,
        )
        .all(...parameters, query.limit, query.offset) as InventoryRow[];
      return {
        items: rows.map(inventorySummary),
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch (error) {
      const message =
        error instanceof Error && error.message.includes('safe integer')
          ? 'Облікове значення перевищує безпечний числовий діапазон'
          : 'Не вдалося прочитати каталог майна';
      const code = error instanceof Error && error.message.includes('safe integer')
        ? 'CATALOG_VALUE_OVERFLOW'
        : 'STORAGE_FAILURE';
      throw new CatalogQueryError(code, message);
    }
  }

  public async getCard(id: string): Promise<InventoryCardDto | null> {
    try {
      const row = this.readInventoryRow(id);
      if (!row) {
        return null;
      }
      return {
        ...inventorySummary(row),
        holderDistribution: this.readHolders(id),
        operationHistory: this.readOperationHistory(id),
        documents: this.readDocuments(id),
      };
    } catch (error) {
      if (error instanceof CatalogQueryError) {
        throw error;
      }
      if (error instanceof Error && error.message.includes('safe integer')) {
        throw new CatalogQueryError(
          'CATALOG_VALUE_OVERFLOW',
          'Облікове значення перевищує безпечний числовий діапазон',
        );
      }
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку майна',
      );
    }
  }

  public async create(
    input: CreateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    try {
      const activeIdentity = this.sqlite
        .prepare(
          `SELECT id
           FROM inventory_items
           WHERE inventory_number = ? AND is_active = 1`,
        )
        .get(input.inventoryNumber);
      if (activeIdentity) {
        return err(activeInventoryNumberExists());
      }
      const id = this.system.createId();
      const timestamp = this.system.now();
      this.sqlite
        .prepare(
          `INSERT INTO inventory_items (
             id, inventory_number, name, unit, unit_price_minor,
             book_number, sheet, is_active, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(
          id,
          input.inventoryNumber,
          input.name,
          input.unit,
          input.unitPriceMinor,
          input.bookNumber,
          input.sheet,
          timestamp,
          timestamp,
        );
      const created = this.readInventoryRow(id);
      return created ? ok(inventorySummary(created)) : err(storageFailure());
    } catch (error) {
      return err(
        isInventoryNumberConflict(error)
          ? activeInventoryNumberExists()
          : storageFailure(),
      );
    }
  }

  public async update(
    id: string,
    input: UpdateInventoryInput,
  ): Promise<Result<InventorySummaryDto, InventoryError>> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE inventory_items
           SET
             inventory_number = ?, name = ?, unit = ?, unit_price_minor = ?,
             book_number = ?, sheet = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.inventoryNumber,
          input.name,
          input.unit,
          input.unitPriceMinor,
          input.bookNumber,
          input.sheet,
          this.system.now(),
          id,
        );
      if (result.changes === 0) {
        return err(inventoryNotFound(id));
      }
      const updated = this.readInventoryRow(id);
      return updated ? ok(inventorySummary(updated)) : err(storageFailure());
    } catch (error) {
      return err(
        isInventoryNumberConflict(error)
          ? activeInventoryNumberExists()
          : storageFailure(),
      );
    }
  }

  public async archive(id: string): Promise<Result<void, InventoryError>> {
    try {
      const result = this.sqlite
        .prepare(
          `UPDATE inventory_items
           SET is_active = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(this.system.now(), id);
      return result.changes === 0
        ? err(inventoryNotFound(id))
        : ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  private readInventoryRow(id: string): InventoryRow | undefined {
    return this.sqlite
      .prepare(
        `SELECT
           inventory_items.id,
           inventory_items.inventory_number AS inventoryNumber,
           inventory_items.name,
           inventory_items.unit,
           inventory_items.unit_price_minor AS unitPriceMinor,
           inventory_items.book_number AS bookNumber,
           inventory_items.sheet,
           inventory_items.is_active AS isActive,
           inventory_items.created_at AS createdAt,
           inventory_items.updated_at AS updatedAt,
           catalog_safe_sum(balances.quantity_milli) AS totalQuantityMilli
         FROM inventory_items
         LEFT JOIN balances ON balances.inventory_item_id = inventory_items.id
         WHERE inventory_items.id = ?
         GROUP BY inventory_items.id`,
      )
      .get(id) as InventoryRow | undefined;
  }

  private readHolders(inventoryId: string): InventoryHolderDto[] {
    return this.sqlite
      .prepare(
        `SELECT
           balances.location_id AS locationId,
           locations.name AS locationName,
           balances.responsible_person_id AS personId,
           responsible_people.name AS personName,
           balances.quantity_milli AS quantityMilli
         FROM balances
         JOIN locations ON locations.id = balances.location_id
         LEFT JOIN responsible_people
           ON responsible_people.id = balances.responsible_person_id
         WHERE balances.inventory_item_id = ? AND balances.quantity_milli > 0
         ORDER BY locations.name, responsible_people.name, balances.location_id`,
      )
      .all(inventoryId) as InventoryHolderDto[];
  }

  private readOperationHistory(inventoryId: string): InventoryOperationDto[] {
    return this.sqlite
      .prepare(
        `SELECT
           operations.id,
           operations.operation_type_id AS operationTypeId,
           operation_types.name AS operationTypeName,
           operations.state,
           operations.operation_date AS operationDate,
           operation_lines.quantity_milli AS quantityMilli,
           operations.document_id AS documentId,
           operations.note,
           operations.edited_at AS editedAt
         FROM operation_lines
         JOIN operations ON operations.id = operation_lines.operation_id
         JOIN operation_types ON operation_types.id = operations.operation_type_id
         WHERE operation_lines.inventory_item_id = ?
         ORDER BY operations.created_at DESC, operations.id DESC`,
      )
      .all(inventoryId) as InventoryOperationDto[];
  }

  private readDocuments(inventoryId: string): InventoryDocumentDto[] {
    const rows = this.sqlite
      .prepare(
        `SELECT
           documents.id,
           documents.document_type_id AS documentTypeId,
           document_types.name AS documentTypeName,
           documents.number,
           documents.document_date AS documentDate,
           documents.status_id AS statusId,
           statuses.name AS statusName,
           documents.note,
           MAX(operations.created_at) AS latestOperationCreatedAt
         FROM operation_lines
         JOIN operations ON operations.id = operation_lines.operation_id
         JOIN documents ON documents.id = operations.document_id
         JOIN document_types ON document_types.id = documents.document_type_id
         JOIN statuses ON statuses.id = documents.status_id
         WHERE operation_lines.inventory_item_id = ?
         GROUP BY documents.id
         ORDER BY latestOperationCreatedAt DESC, documents.id DESC`,
      )
      .all(inventoryId) as InventoryDocumentRow[];
    return rows.map((row) => ({
      id: row.id,
      documentTypeId: row.documentTypeId,
      documentTypeName: row.documentTypeName,
      number: row.number,
      documentDate: row.documentDate,
      statusId: row.statusId,
      statusName: row.statusName,
      note: row.note,
    }));
  }
}

export class SqliteReferenceRepository implements ReferenceRepository {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {}

  public async list(
    kind: ReferenceKind,
    includeInactive: boolean,
  ): Promise<readonly ReferenceDto[]> {
    try {
      const activeClause = includeInactive ? '' : 'WHERE is_active = 1';
      const rows = this.sqlite
        .prepare(
          `SELECT
             id, name, is_active AS isActive,
             created_at AS createdAt, updated_at AS updatedAt
           FROM ${referenceTables[kind]}
           ${activeClause}
           ORDER BY name, id`,
        )
        .all() as ReferenceRow[];
      return rows.map((row) => ({ ...row, isActive: row.isActive === 1 }));
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати довідник',
      );
    }
  }

  public async create(
    kind: ReferenceKind,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    try {
      const id = this.system.createId();
      const timestamp = this.system.now();
      this.sqlite
        .prepare(
          `INSERT INTO ${referenceTables[kind]}
             (id, name, is_active, created_at, updated_at)
           VALUES (?, ?, 1, ?, ?)`,
        )
        .run(id, name, timestamp, timestamp);
      const created = this.read(kind, id);
      return created ? ok(created) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async update(
    kind: ReferenceKind,
    id: string,
    name: string,
  ): Promise<Result<ReferenceDto, ReferenceError>> {
    try {
      const update = this.sqlite
        .prepare(
          `UPDATE ${referenceTables[kind]}
           SET name = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(name, this.system.now(), id);
      if (update.changes === 0) {
        return err(this.notFound(kind, id));
      }
      const updated = this.read(kind, id);
      return updated ? ok(updated) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async deactivate(
    kind: ReferenceKind,
    id: string,
  ): Promise<Result<void, ReferenceError>> {
    try {
      const update = this.sqlite
        .prepare(
          `UPDATE ${referenceTables[kind]}
           SET is_active = 0, updated_at = ?
           WHERE id = ?`,
        )
        .run(this.system.now(), id);
      return update.changes === 0
        ? err(this.notFound(kind, id))
        : ok(undefined);
    } catch {
      return err(storageFailure());
    }
  }

  public async replaceDocumentTypeStatusOrder(
    documentTypeId: string,
    statusIds: readonly string[],
  ): Promise<Result<readonly DocumentTypeStatusDto[], ReferenceError>> {
    try {
      if (!this.read('DOCUMENT_TYPE', documentTypeId)) {
        return err(this.notFound('DOCUMENT_TYPE', documentTypeId));
      }
      for (const statusId of statusIds) {
        const status = this.read('STATUS', statusId);
        const existingMapping = this.sqlite.prepare(
          `SELECT 1 FROM document_type_statuses
           WHERE document_type_id = ? AND status_id = ?`,
        ).get(documentTypeId, statusId);
        if (!status || (!status.isActive && existingMapping === undefined)) {
          return err(this.notFound('STATUS', statusId));
        }
      }
      if (this.hasUsedOmittedStatus(documentTypeId, statusIds)) {
        return err({
          code: 'STATUS_CONFIGURATION_IN_USE',
          message: 'Використаний статус можна деактивувати, але не вилучити з налаштування типу документа',
        });
      }
      const replace = this.sqlite.transaction(() => {
        const currentMaximum = this.sqlite
          .prepare(
            `SELECT COALESCE(MAX(sort_order), -1) AS maximum
             FROM document_type_statuses
             WHERE document_type_id = ?`,
          )
          .get(documentTypeId) as { maximum: number };
        const temporaryOffset = currentMaximum.maximum + 1;
        this.sqlite
          .prepare(
            `UPDATE document_type_statuses
             SET sort_order = sort_order + ?, updated_at = ?
             WHERE document_type_id = ?`,
          )
          .run(temporaryOffset, this.system.now(), documentTypeId);
        const insert = this.sqlite.prepare(
          `INSERT INTO document_type_statuses (
             document_type_id, status_id, sort_order, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(document_type_id, status_id) DO UPDATE SET
             sort_order = excluded.sort_order,
             updated_at = excluded.updated_at`,
        );
        for (const [sortOrder, statusId] of statusIds.entries()) {
          const timestamp = this.system.now();
          insert.run(documentTypeId, statusId, sortOrder, timestamp, timestamp);
        }
        if (statusIds.length === 0) {
          this.sqlite
            .prepare(
              'DELETE FROM document_type_statuses WHERE document_type_id = ?',
            )
            .run(documentTypeId);
        } else {
          const placeholders = statusIds.map(() => '?').join(', ');
          this.sqlite
            .prepare(
              `DELETE FROM document_type_statuses
               WHERE document_type_id = ? AND status_id NOT IN (${placeholders})`,
            )
            .run(documentTypeId, ...statusIds);
        }
      });
      replace.immediate();
      return ok(this.readDocumentTypeStatuses(documentTypeId, true));
    } catch {
      return err(storageFailure());
    }
  }

  public async listDocumentTypeStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): Promise<readonly DocumentTypeStatusDto[]> {
    try {
      return this.readDocumentTypeStatuses(documentTypeId, includeInactive);
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати статуси типу документа',
      );
    }
  }

  private read(kind: ReferenceKind, id: string): ReferenceDto | undefined {
    const row = this.sqlite
      .prepare(
        `SELECT
           id, name, is_active AS isActive,
           created_at AS createdAt, updated_at AS updatedAt
         FROM ${referenceTables[kind]}
         WHERE id = ?`,
      )
      .get(id) as ReferenceRow | undefined;
    return row ? { ...row, isActive: row.isActive === 1 } : undefined;
  }

  private readDocumentTypeStatuses(
    documentTypeId: string,
    includeInactive: boolean,
  ): DocumentTypeStatusDto[] {
    const activeClause = includeInactive ? '' : 'AND statuses.is_active = 1';
    return this.sqlite
      .prepare(
        `SELECT
           document_type_statuses.document_type_id AS documentTypeId,
           document_type_statuses.status_id AS statusId,
           statuses.name AS statusName,
           statuses.is_active AS statusIsActive,
           document_type_statuses.sort_order AS sortOrder,
           document_type_statuses.is_final AS isFinal
         FROM document_type_statuses
         JOIN statuses ON statuses.id = document_type_statuses.status_id
         WHERE document_type_statuses.document_type_id = ? ${activeClause}
         ORDER BY document_type_statuses.sort_order, statuses.id`,
      )
      .all(documentTypeId)
      .map((row) => {
        const typed = row as Omit<DocumentTypeStatusDto, 'statusIsActive' | 'isFinal'> & {
          statusIsActive: number;
          isFinal: number;
        };
        return { ...typed, statusIsActive: typed.statusIsActive === 1, isFinal: typed.isFinal === 1 };
      });
  }

  public async setDocumentTypeStatusFinality(
    input: SetDocumentTypeStatusFinalityInput,
  ): Promise<Result<DocumentTypeStatusDto, ReferenceError>> {
    try {
      const result = this.sqlite.prepare(
        `UPDATE document_type_statuses SET is_final = ?, updated_at = ?
         WHERE document_type_id = ? AND status_id = ?`,
      ).run(input.isFinal ? 1 : 0, this.system.now(), input.documentTypeId, input.statusId);
      if (result.changes === 0) {
        return err({
          code: 'STATUS_CONFIGURATION_NOT_FOUND',
          message: 'Налаштування статусу для типу документа не знайдено',
        });
      }
      const configured = this.readDocumentTypeStatuses(input.documentTypeId, true)
        .find(({ statusId }) => statusId === input.statusId);
      return configured ? ok(configured) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  private hasUsedOmittedStatus(
    documentTypeId: string,
    retainedStatusIds: readonly string[],
  ): boolean {
    const retainedClause = retainedStatusIds.length === 0
      ? ''
      : `AND document_type_statuses.status_id NOT IN (${retainedStatusIds
          .map(() => '?')
          .join(', ')})`;
    return this.sqlite
      .prepare(
        `SELECT 1
         FROM document_type_statuses
         JOIN documents
           ON documents.document_type_id = document_type_statuses.document_type_id
          AND documents.status_id = document_type_statuses.status_id
         WHERE document_type_statuses.document_type_id = ?
           ${retainedClause}
         LIMIT 1`,
      )
      .get(documentTypeId, ...retainedStatusIds) !== undefined;
  }

  private notFound(kind: ReferenceKind, id: string): ReferenceError {
    return {
      code: 'CATALOG_RECORD_NOT_FOUND',
      message: 'Довідниковий запис не знайдено',
      recordType: kind,
      recordId: id,
    };
  }
}

export class SqliteDocumentRepository implements DocumentRepository {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly system: CatalogSystem = defaultSystem,
  ) {
    this.sqlite.function(
      'catalog_casefold',
      { deterministic: true },
      (value: unknown) => String(value).toLocaleLowerCase('uk-UA'),
    );
  }

  public async list(query: DocumentSearch): Promise<Page<DocumentDto>> {
    try {
      const parameters: unknown[] = [];
      const clauses: string[] = [];
      if (query.query.length > 0) {
        clauses.push(`(
          catalog_casefold(documents.number) LIKE catalog_casefold(?)
          OR catalog_casefold(document_types.name) LIKE catalog_casefold(?)
          OR catalog_casefold(statuses.name) LIKE catalog_casefold(?)
        )`);
        const pattern = `%${query.query}%`;
        parameters.push(pattern, pattern, pattern);
      }
      if (query.documentTypeId) {
        clauses.push('documents.document_type_id = ?');
        parameters.push(query.documentTypeId);
      }
      if (query.statusId) {
        clauses.push('documents.status_id = ?');
        parameters.push(query.statusId);
      }
      if (query.dateFrom) {
        clauses.push('documents.document_date >= ?');
        parameters.push(query.dateFrom);
      }
      if (query.dateTo) {
        clauses.push('documents.document_date <= ?');
        parameters.push(query.dateTo);
      }
      if (query.completion) {
        clauses.push('document_type_statuses.is_final = ?');
        parameters.push(query.completion === 'FINAL' ? 1 : 0);
      }
      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const total = this.sqlite
        .prepare(
          `SELECT COUNT(*) AS count
           FROM documents
           JOIN document_types ON document_types.id = documents.document_type_id
           JOIN statuses ON statuses.id = documents.status_id
           JOIN document_type_statuses
             ON document_type_statuses.document_type_id = documents.document_type_id
            AND document_type_statuses.status_id = documents.status_id
           ${where}`,
        )
        .get(...parameters) as { count: number };
      const rows = this.sqlite
        .prepare(
          `${this.documentSelect()}
           ${where}
           ORDER BY documents.document_date DESC, documents.created_at DESC, documents.id
           LIMIT ? OFFSET ?`,
        )
        .all(...parameters, query.limit, query.offset) as DocumentDto[];
      return {
        items: rows,
        total: total.count,
        limit: query.limit ?? 50,
        offset: query.offset ?? 0,
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати список документів',
      );
    }
  }

  public async getCard(id: string): Promise<DocumentCardDto | null> {
    try {
      const document = this.readDocument(id);
      if (!document) {
        return null;
      }
      return {
        ...document,
        linkedDocuments: this.readLinkedDocuments(id),
        linkedOperations: this.readLinkedOperations(id),
      };
    } catch {
      throw new CatalogQueryError(
        'STORAGE_FAILURE',
        'Не вдалося прочитати картку документа',
      );
    }
  }

  public async create(
    input: DocumentInput,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>> {
    try {
      const save = this.sqlite.transaction(() => {
        const statusValidation = this.validateStatus(
          input.documentTypeId,
          input.statusId,
        );
        if (!statusValidation.ok) {
          return statusValidation;
        }
        const possibleDuplicate = this.hasDuplicate(input);
        const id = this.system.createId();
        const timestamp = this.system.now();
        this.sqlite
          .prepare(
            `INSERT INTO documents (
               id, document_type_id, number, document_date,
               status_id, note, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.documentTypeId,
            input.number,
            input.documentDate,
            input.statusId,
            input.note,
            timestamp,
            timestamp,
          );
        const document = this.readDocument(id);
        return document
          ? ok({ document, possibleDuplicate })
          : err(storageFailure());
      });
      return save.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async update(
    id: string,
    input: DocumentInput,
  ): Promise<Result<DocumentSaveResult, DocumentCatalogError>> {
    try {
      const save = this.sqlite.transaction(() => {
        const previous = this.readDocument(id);
        if (!previous) {
          return err(this.notFound('DOCUMENT', id));
        }
        const statusValidation = this.validateStatus(
          input.documentTypeId,
          input.statusId,
          { documentTypeId: previous.documentTypeId, statusId: previous.statusId },
        );
        if (!statusValidation.ok) {
          return statusValidation;
        }
        const possibleDuplicate = this.hasDuplicate(input, id);
        this.sqlite
          .prepare(
            `UPDATE documents
             SET document_type_id = ?, number = ?, document_date = ?,
                 status_id = ?, note = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            input.documentTypeId,
            input.number,
            input.documentDate,
            input.statusId,
            input.note,
            this.system.now(),
            id,
          );
        const document = this.readDocument(id);
        return document
          ? ok({ document, possibleDuplicate })
          : err(storageFailure());
      });
      return save.immediate();
    } catch {
      return err(storageFailure());
    }
  }

  public async setStatus(
    id: string,
    statusId: string,
  ): Promise<Result<DocumentDto, DocumentCatalogError>> {
    try {
      const document = this.readDocument(id);
      if (!document) {
        return err(this.notFound('DOCUMENT', id));
      }
      const validation = this.validateStatus(document.documentTypeId, statusId);
      if (!validation.ok) {
        return validation;
      }
      this.sqlite
        .prepare(
          `UPDATE documents SET status_id = ?, updated_at = ? WHERE id = ?`,
        )
        .run(statusId, this.system.now(), id);
      const updated = this.readDocument(id);
      return updated ? ok(updated) : err(storageFailure());
    } catch {
      return err(storageFailure());
    }
  }

  public async linkDocuments(
    input: LinkDocumentsInput,
  ): Promise<Result<void, DocumentCatalogError>> {
    try {
      if (!this.readDocument(input.sourceDocumentId)) {
        return err(this.notFound('DOCUMENT', input.sourceDocumentId));
      }
      if (!this.readDocument(input.targetDocumentId)) {
        return err(this.notFound('DOCUMENT', input.targetDocumentId));
      }
      this.sqlite
        .prepare(
          `INSERT INTO document_links
            (source_document_id, target_document_id, created_at)
           VALUES (?, ?, ?)`,
        )
        .run(
          input.sourceDocumentId,
          input.targetDocumentId,
          this.system.now(),
        );
      return ok(undefined);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('UNIQUE constraint failed')
      ) {
        return err({
          code: 'DOCUMENT_ALREADY_LINKED',
          message: 'Документи вже пов’язані',
        });
      }
      return err(storageFailure());
    }
  }

  private readDocument(id: string): DocumentDto | undefined {
    return this.sqlite
      .prepare(`${this.documentSelect()} WHERE documents.id = ?`)
      .get(id) as DocumentDto | undefined;
  }

  private readLinkedDocuments(id: string): DocumentDto[] {
    return this.sqlite
      .prepare(
        `${this.documentSelect()}
         JOIN (
           SELECT target_document_id AS linked_document_id
           FROM document_links WHERE source_document_id = ?
           UNION
           SELECT source_document_id AS linked_document_id
           FROM document_links WHERE target_document_id = ?
         ) links ON links.linked_document_id = documents.id
         ORDER BY documents.document_date DESC, documents.id`,
      )
      .all(id, id) as DocumentDto[];
  }

  private readLinkedOperations(documentId: string): LinkedOperationDto[] {
    const operations = this.sqlite
      .prepare(
        `SELECT
           operations.id,
           operations.operation_type_id AS operationTypeId,
           operation_types.name AS operationTypeName,
           operations.state,
           operations.operation_date AS operationDate,
           operations.note
         FROM operations
         JOIN operation_types ON operation_types.id = operations.operation_type_id
         WHERE operations.document_id = ?
         ORDER BY operations.operation_date DESC, operations.created_at DESC, operations.id`,
      )
      .all(documentId) as Omit<LinkedOperationDto, 'lines'>[];
    return operations.map((operation) => ({
      ...operation,
      lines: this.readLinkedOperationLines(operation.id),
    }));
  }

  private readLinkedOperationLines(operationId: string): LinkedOperationLineDto[] {
    return this.sqlite.prepare(
      `SELECT operation_lines.inventory_item_id AS inventoryItemId,
              inventory_items.inventory_number AS inventoryNumber,
              inventory_items.name AS inventoryName,
              inventory_items.unit,
              operation_lines.quantity_milli AS quantityMilli
       FROM operation_lines
       JOIN inventory_items ON inventory_items.id = operation_lines.inventory_item_id
       WHERE operation_lines.operation_id = ?
       ORDER BY operation_lines.created_at, operation_lines.id`,
    ).all(operationId) as LinkedOperationLineDto[];
  }

  private validateStatus(
    documentTypeId: string,
    statusId: string,
    retained?: { documentTypeId: string; statusId: string },
  ): Result<void, DocumentCatalogError> {
    const allowed = this.sqlite
      .prepare(
        `SELECT 1
         FROM document_type_statuses
         JOIN document_types
           ON document_types.id = document_type_statuses.document_type_id
         JOIN statuses ON statuses.id = document_type_statuses.status_id
         WHERE document_type_statuses.document_type_id = ?
           AND document_type_statuses.status_id = ?
           AND document_types.is_active = 1
           AND (
             statuses.is_active = 1
             OR (? = document_type_statuses.document_type_id
                 AND ? = document_type_statuses.status_id)
           )`,
      )
      .get(documentTypeId, statusId, retained?.documentTypeId ?? '', retained?.statusId ?? '');
    return allowed
      ? ok(undefined)
      : err({
          code: 'STATUS_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
          message: 'Статус не дозволений для цього типу документа',
        });
  }

  private hasDuplicate(input: DocumentInput, excludedId?: string): boolean {
    const exclusion = excludedId === undefined ? '' : 'AND id <> ?';
    const parameters = [
      input.documentTypeId,
      input.number,
      input.documentDate,
      ...(excludedId === undefined ? [] : [excludedId]),
    ];
    return this.sqlite
      .prepare(
        `SELECT 1 FROM documents
         WHERE document_type_id = ? AND number = ? AND document_date = ?
         ${exclusion}
         LIMIT 1`,
      )
      .get(...parameters) !== undefined;
  }

  private documentSelect(): string {
    return `SELECT
      documents.id,
      documents.document_type_id AS documentTypeId,
      document_types.name AS documentTypeName,
      documents.number,
      documents.document_date AS documentDate,
      documents.status_id AS statusId,
      statuses.name AS statusName,
      documents.note,
      documents.created_at AS createdAt,
      documents.updated_at AS updatedAt
    FROM documents
    JOIN document_types ON document_types.id = documents.document_type_id
    JOIN statuses ON statuses.id = documents.status_id
    JOIN document_type_statuses
      ON document_type_statuses.document_type_id = documents.document_type_id
     AND document_type_statuses.status_id = documents.status_id`;
  }

  private notFound(
    recordType: 'DOCUMENT',
    recordId: string,
  ): DocumentCatalogError {
    return {
      code: 'CATALOG_RECORD_NOT_FOUND',
      message: 'Документ не знайдено',
      recordType,
      recordId,
    };
  }
}
