import type BetterSqlite3 from 'better-sqlite3';
import type {
  JournalInsertion,
  JournalReplacement,
  OperationJournal,
  OperationRecord,
} from '../../../application/operations/ports';
import type { MovementPrimitive } from '../../../domain/operations/movement';
import type { OperationDraft, OperationState } from '../../../domain/operations/operations';

type Database = BetterSqlite3.Database;

/** A journal row without its basis documents: what replay needs. */
type JournalMovement = Omit<OperationRecord, 'basisDocumentIds'>;

type PersistedOperationRow = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

/**
 * SQLite `OperationJournal` over `operations`, `operation_lines` and `operation_basis_documents`;
 * line ids come from `createId`.
 */
export class SqliteOperationJournal implements OperationJournal<Database> {
  public constructor(private readonly system: { readonly createId: () => string }) {}

  public insert(transaction: Database, insertion: JournalInsertion): OperationRecord {
    const { operationId, draft, createdAt, postedAt } = insertion;
    transaction
      .prepare(
        `INSERT INTO operations (
          id,
          operation_type_id,
          state,
          operation_date,
          note,
          source_location_id,
          source_person_id,
          destination_location_id,
          destination_person_id,
          posted_at,
          edited_at,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        operationId,
        draft.operationTypeId,
        draft.state,
        draft.operationDate,
        draft.note,
        draft.source?.locationId ?? null,
        draft.source?.personId ?? null,
        draft.destination?.locationId ?? null,
        draft.destination?.personId ?? null,
        postedAt,
        null,
        createdAt,
        createdAt,
      );
    this.insertLines(transaction, { operationId, draft, timestamp: createdAt });
    this.insertBasisDocuments(transaction, { operationId, draft });
    return this.recordFromDraft(
      operationId,
      draft,
      this.resolvePrimitive(transaction, draft.operationTypeId),
      null,
      createdAt,
      createdAt,
    );
  }

  public replace(transaction: Database, replacement: JournalReplacement): OperationRecord {
    const { operationId, draft, createdAt, updatedAt, postedAt, editedAt } = replacement;
    transaction
      .prepare(
        `UPDATE operations
         SET
           operation_type_id = ?,
           state = ?,
           operation_date = ?,
           note = ?,
           source_location_id = ?,
           source_person_id = ?,
           destination_location_id = ?,
           destination_person_id = ?,
           posted_at = ?,
           edited_at = ?,
           updated_at = ?
         WHERE id = ?`,
      )
      .run(
        draft.operationTypeId,
        draft.state,
        draft.operationDate,
        draft.note,
        draft.source?.locationId ?? null,
        draft.source?.personId ?? null,
        draft.destination?.locationId ?? null,
        draft.destination?.personId ?? null,
        postedAt,
        editedAt,
        updatedAt,
        operationId,
      );
    transaction.prepare('DELETE FROM operation_lines WHERE operation_id = ?').run(operationId);
    this.insertLines(transaction, { operationId, draft, timestamp: updatedAt });
    transaction
      .prepare('DELETE FROM operation_basis_documents WHERE operation_id = ?')
      .run(operationId);
    this.insertBasisDocuments(transaction, { operationId, draft });
    return this.recordFromDraft(
      operationId,
      draft,
      this.resolvePrimitive(transaction, draft.operationTypeId),
      editedAt,
      createdAt,
      updatedAt,
    );
  }

  public isLaunchReferenced(transaction: Database, operationId: string): boolean {
    return (
      transaction
        .prepare(
          `SELECT 1
           FROM operation_lines
           WHERE service_operation_id = ? AND operation_id <> ?
           UNION ALL
           SELECT 1 FROM operation_line_service_origins AS origins
           JOIN operation_lines AS lines ON lines.id = origins.operation_line_id
           WHERE origins.service_operation_id = ? AND lines.operation_id <> ?
           LIMIT 1`,
        )
        .get(operationId, operationId, operationId, operationId) !== undefined
    );
  }

  public delete(transaction: Database, operationId: string): void {
    transaction.prepare('DELETE FROM operations WHERE id = ?').run(operationId);
  }

  public resolvePrimitive(transaction: Database, operationTypeId: string): MovementPrimitive {
    const row = transaction
      .prepare('SELECT primitive FROM operation_types WHERE id = ?')
      .get(operationTypeId) as { primitive: MovementPrimitive } | undefined;
    if (!row) {
      throw new Error('Operation type disappeared during transaction');
    }
    return row.primitive;
  }

  public find(transaction: Database, operationId: string): OperationRecord | null {
    const movement = this.findMovement(transaction, operationId);
    if (!movement) {
      return null;
    }
    // Insertion order is the order the request gave.
    const basisDocumentIds = transaction
      .prepare(
        'SELECT document_id FROM operation_basis_documents WHERE operation_id = ? ORDER BY rowid',
      )
      .pluck()
      .all(operationId) as string[];
    return { ...movement, basisDocumentIds };
  }

  /**
   * Posted operations in posting order without their basis documents. It reads only the movement
   * columns every schema since stamp 5 has, so the service-date transition can replay a stamp-5
   * candidate with it.
   */
  public readPostedMovementsChronologically(transaction: Database): JournalMovement[] {
    return this.postedIdsChronologically(transaction).map((id) => {
      const movement = this.findMovement(transaction, id);
      if (!movement) {
        throw new Error('Posted operation disappeared during transaction');
      }
      return movement;
    });
  }

  private findMovement(transaction: Database, operationId: string): JournalMovement | null {
    const row = transaction
      .prepare(
        `SELECT
          operations.id,
          operations.operation_type_id AS operationTypeId,
          operation_types.primitive AS primitive,
          operations.state,
          operations.operation_date AS operationDate,
          operations.note,
          operations.source_location_id AS sourceLocationId,
          operations.source_person_id AS sourcePersonId,
          operations.destination_location_id AS destinationLocationId,
          operations.destination_person_id AS destinationPersonId,
          operations.edited_at AS editedAt,
          operations.created_at AS createdAt,
          operations.updated_at AS updatedAt
        FROM operations
        JOIN operation_types
          ON operation_types.id = operations.operation_type_id
        WHERE operations.id = ?`,
      )
      .get(operationId) as PersistedOperationRow | undefined;
    if (!row) {
      return null;
    }

    const lines = transaction
      .prepare(
        `SELECT
          inventory_item_id AS inventoryItemId,
          quantity_milli AS quantityMilli,
          served_since AS servedSince
        FROM operation_lines
        WHERE operation_id = ?
        ORDER BY created_at, id`,
      )
      .all(operationId) as OperationRecord['lines'];

    return {
      id: row.id,
      operationTypeId: row.operationTypeId,
      primitive: row.primitive,
      state: row.state,
      operationDate: row.operationDate,
      note: row.note,
      source:
        row.sourceLocationId === null
          ? null
          : {
              locationId: row.sourceLocationId,
              personId: row.sourcePersonId,
            },
      destination:
        row.destinationLocationId === null
          ? null
          : {
              locationId: row.destinationLocationId,
              personId: row.destinationPersonId,
            },
      lines,
      editedAt: row.editedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  public readPostedChronologically(transaction: Database): OperationRecord[] {
    return this.findAll(
      transaction,
      this.postedIdsChronologically(transaction).map((id) => ({ id })),
    );
  }

  private postedIdsChronologically(transaction: Database): string[] {
    return transaction
      .prepare(
        `SELECT id
         FROM operations
         WHERE state = 'POSTED'
         ORDER BY posted_at, id`,
      )
      .pluck()
      .all() as string[];
  }

  /** Posted operations dated on or before `operationDate` (`YYYY-MM-DD`), in posting order. */
  public readPostedUpTo(transaction: Database, operationDate: string): OperationRecord[] {
    const operationIds = transaction
      .prepare(
        `SELECT id
         FROM operations
         WHERE state = 'POSTED' AND operation_date <= ?
         ORDER BY posted_at, id`,
      )
      .all(operationDate) as { id: string }[];
    return this.findAll(transaction, operationIds);
  }

  private findAll(
    transaction: Database,
    operationIds: readonly { readonly id: string }[],
  ): OperationRecord[] {
    return operationIds.map(({ id }) => {
      const operation = this.find(transaction, id);
      if (!operation) {
        throw new Error('Posted operation disappeared during transaction');
      }
      return operation;
    });
  }

  public findPostedAt(transaction: Database, operationId: string): string | null {
    const row = transaction
      .prepare('SELECT posted_at AS postedAt FROM operations WHERE id = ?')
      .get(operationId) as { postedAt: string | null } | undefined;
    return row?.postedAt ?? null;
  }

  public nextTimestamp(
    transaction: Database,
    input:
      | { readonly kind: 'CREATED' | 'POSTED'; readonly proposed: string }
      | { readonly kind: 'UPDATED'; readonly proposed: string; readonly previous: string },
  ): string {
    switch (input.kind) {
      case 'CREATED': {
        const latest = transaction
          .prepare('SELECT MAX(created_at) AS createdAt FROM operations')
          .get() as { createdAt: string | null };
        if (latest.createdAt === null) {
          return input.proposed;
        }
        return this.timestampAfter(input.proposed, latest.createdAt);
      }
      case 'POSTED': {
        const latest = transaction
          .prepare('SELECT MAX(posted_at) AS postedAt FROM operations')
          .get() as { postedAt: string | null };
        if (latest.postedAt === null) {
          return input.proposed;
        }
        return this.timestampAfter(input.proposed, latest.postedAt);
      }
      case 'UPDATED':
        return this.timestampAfter(input.proposed, input.previous);
    }
  }

  private insertLines(
    transaction: Database,
    input: {
      readonly operationId: string;
      readonly draft: OperationDraft;
      readonly timestamp: string;
    },
  ): void {
    const { operationId, draft, timestamp } = input;
    const insertLine = transaction.prepare(
      `INSERT INTO operation_lines (
        id,
        operation_id,
        inventory_item_id,
        service_operation_id,
        served_since,
        quantity_milli,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const line of draft.lines) {
      insertLine.run(
        this.system.createId(),
        operationId,
        line.inventoryItemId,
        null,
        line.servedSince,
        line.quantityMilli,
        timestamp,
      );
    }
  }

  private insertBasisDocuments(
    transaction: Database,
    input: { readonly operationId: string; readonly draft: OperationDraft },
  ): void {
    const insertBasis = transaction.prepare(
      'INSERT INTO operation_basis_documents (operation_id, document_id) VALUES (?, ?)',
    );
    for (const documentId of input.draft.basisDocumentIds) {
      insertBasis.run(input.operationId, documentId);
    }
  }

  private recordFromDraft(
    operationId: string,
    draft: OperationDraft,
    primitive: MovementPrimitive,
    editedAt: string | null,
    createdAt: string,
    updatedAt: string,
  ): OperationRecord {
    return {
      id: operationId,
      operationTypeId: draft.operationTypeId,
      primitive,
      state: draft.state,
      operationDate: draft.operationDate,
      note: draft.note,
      basisDocumentIds: draft.basisDocumentIds,
      source: draft.source,
      destination: draft.destination,
      lines: draft.lines,
      editedAt,
      createdAt,
      updatedAt,
    };
  }

  private timestampAfter(proposedTimestamp: string, floor: string): string {
    if (proposedTimestamp > floor) {
      return proposedTimestamp;
    }
    return new Date(Date.parse(floor) + 1).toISOString();
  }
}
