import type BetterSqlite3 from 'better-sqlite3';
import type {
  OperationDto,
  PersistOperationInput,
  ReplaceOperationInput,
} from '../../application/ports/operation-repository';
import type { MovementPrimitive } from '../../domain/movement';
import type { OperationDraft, OperationState } from '../../domain/operations';

type PersistedOperationRow = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly primitive: MovementPrimitive;
  readonly state: OperationState;
  readonly operationDate: string;
  readonly note: string | null;
  readonly documentId: string | null;
  readonly sourceLocationId: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationPersonId: string | null;
  readonly editedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

type JournalReplacement = {
  readonly input: ReplaceOperationInput;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly postedAt: string | null;
  readonly editedAt: string | null;
};

type JournalInsertion = {
  readonly input: PersistOperationInput;
  readonly createdAt: string;
  readonly postedAt: string | null;
};

export class SqliteOperationJournal {
  public constructor(
    private readonly sqlite: BetterSqlite3.Database,
    private readonly createId: () => string,
  ) {}

  public insert(insertion: JournalInsertion): OperationDto {
    const { input, createdAt, postedAt } = insertion;
    const { operationId } = input;
    this.sqlite
      .prepare(
        `INSERT INTO operations (
          id,
          operation_type_id,
          state,
          operation_date,
          note,
          document_id,
          source_location_id,
          source_person_id,
          destination_location_id,
          destination_person_id,
          posted_at,
          edited_at,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        operationId,
        input.draft.operationTypeId,
        input.draft.state,
        input.draft.operationDate,
        input.draft.note,
        input.draft.documentId,
        input.draft.source?.locationId ?? null,
        input.draft.source?.personId ?? null,
        input.draft.destination?.locationId ?? null,
        input.draft.destination?.personId ?? null,
        postedAt,
        null,
        createdAt,
        createdAt,
      );
    this.insertLines(operationId, input.draft, createdAt);
    return this.dtoFromDraft(
      operationId,
      input.draft,
      this.resolvePrimitive(input.draft.operationTypeId),
      null,
      createdAt,
      createdAt,
    );
  }

  public replace(replacement: JournalReplacement): OperationDto {
    const { input, createdAt, updatedAt, postedAt, editedAt } = replacement;
    this.sqlite
      .prepare(
        `UPDATE operations
         SET
           operation_type_id = ?,
           state = ?,
           operation_date = ?,
           note = ?,
           document_id = ?,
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
        input.draft.operationTypeId,
        input.draft.state,
        input.draft.operationDate,
        input.draft.note,
        input.draft.documentId,
        input.draft.source?.locationId ?? null,
        input.draft.source?.personId ?? null,
        input.draft.destination?.locationId ?? null,
        input.draft.destination?.personId ?? null,
        postedAt,
        editedAt,
        updatedAt,
        input.operationId,
      );
    this.sqlite
      .prepare('DELETE FROM operation_lines WHERE operation_id = ?')
      .run(input.operationId);
    this.insertLines(input.operationId, input.draft, updatedAt);
    return this.dtoFromDraft(
      input.operationId,
      input.draft,
      this.resolvePrimitive(input.draft.operationTypeId),
      editedAt,
      createdAt,
      updatedAt,
    );
  }

  /** Whether another operation's lines take a share launched by this one. */
  public isLaunchReferenced(operationId: string): boolean {
    return (
      this.sqlite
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

  public delete(operationId: string): void {
    this.sqlite.prepare('DELETE FROM operations WHERE id = ?').run(operationId);
  }

  public resolvePrimitive(operationTypeId: string): MovementPrimitive {
    const row = this.sqlite
      .prepare('SELECT primitive FROM operation_types WHERE id = ?')
      .get(operationTypeId) as { primitive: MovementPrimitive } | undefined;
    if (!row) {
      throw new Error('Operation type disappeared during transaction');
    }
    return row.primitive;
  }

  public find(operationId: string): OperationDto | undefined {
    const row = this.sqlite
      .prepare(
        `SELECT
          operations.id,
          operations.operation_type_id AS operationTypeId,
          operation_types.primitive AS primitive,
          operations.state,
          operations.operation_date AS operationDate,
          operations.note,
          operations.document_id AS documentId,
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
      return undefined;
    }

    const lines = this.sqlite
      .prepare(
        `SELECT
          inventory_item_id AS inventoryItemId,
          quantity_milli AS quantityMilli,
          served_since AS servedSince
        FROM operation_lines
        WHERE operation_id = ?
        ORDER BY created_at, id`,
      )
      .all(operationId) as OperationDto['lines'];

    return {
      id: row.id,
      operationTypeId: row.operationTypeId,
      primitive: row.primitive,
      state: row.state,
      operationDate: row.operationDate,
      note: row.note,
      documentId: row.documentId,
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

  public readPostedChronologically(): OperationDto[] {
    const operationIds = this.sqlite
      .prepare(
        `SELECT id
         FROM operations
         WHERE state = 'POSTED'
         ORDER BY posted_at, id`,
      )
      .all() as { id: string }[];

    return operationIds.map(({ id }) => {
      const operation = this.find(id);
      if (!operation) {
        throw new Error('Posted operation disappeared during transaction');
      }
      return operation;
    });
  }

  public findPostedAt(operationId: string): string | null {
    const row = this.sqlite
      .prepare('SELECT posted_at AS postedAt FROM operations WHERE id = ?')
      .get(operationId) as { postedAt: string | null } | undefined;
    return row?.postedAt ?? null;
  }

  public nextCreatedAt(proposedTimestamp: string): string {
    const latest = this.sqlite
      .prepare('SELECT MAX(created_at) AS createdAt FROM operations')
      .get() as { createdAt: string | null };
    if (latest.createdAt === null) {
      return proposedTimestamp;
    }

    return this.timestampAfter(proposedTimestamp, latest.createdAt);
  }

  public nextUpdatedAt(proposedTimestamp: string, previousUpdatedAt: string): string {
    return this.timestampAfter(proposedTimestamp, previousUpdatedAt);
  }

  public nextPostedAt(proposedTimestamp: string): string {
    const latest = this.sqlite
      .prepare('SELECT MAX(posted_at) AS postedAt FROM operations')
      .get() as { postedAt: string | null };
    if (latest.postedAt === null) {
      return proposedTimestamp;
    }
    return this.timestampAfter(proposedTimestamp, latest.postedAt);
  }

  private insertLines(operationId: string, draft: OperationDraft, timestamp: string): void {
    const insertLine = this.sqlite.prepare(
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
        this.createId(),
        operationId,
        line.inventoryItemId,
        null,
        line.servedSince,
        line.quantityMilli,
        timestamp,
      );
    }
  }

  private dtoFromDraft(
    operationId: string,
    draft: OperationDraft,
    primitive: MovementPrimitive,
    editedAt: string | null,
    createdAt: string,
    updatedAt: string,
  ): OperationDto {
    return {
      id: operationId,
      operationTypeId: draft.operationTypeId,
      primitive,
      state: draft.state,
      operationDate: draft.operationDate,
      note: draft.note,
      documentId: draft.documentId,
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
