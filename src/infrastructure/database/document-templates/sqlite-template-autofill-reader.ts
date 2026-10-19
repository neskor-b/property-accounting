import type BetterSqlite3 from 'better-sqlite3';
import type {
  AutofillOperationRecord,
  TemplateAutofillReader,
} from '../../../application/document-templates/ports';
import type { MovementPrimitive } from '../../../domain/operations/movement';
import { readOrStorageFailure } from '../read-or-storage-failure';

type OperationRow = {
  readonly id: string;
  readonly operationTypeId: string;
  readonly operationTypeName: string;
  readonly primitive: MovementPrimitive;
  readonly state: 'DRAFT' | 'POSTED';
  readonly operationDate: string;
  readonly createdAt: string;
  readonly sourceLocationId: string | null;
  readonly sourceLocationName: string | null;
  readonly sourcePersonId: string | null;
  readonly destinationLocationId: string | null;
  readonly destinationLocationName: string | null;
  readonly destinationPersonId: string | null;
};

type LineRow = {
  readonly id: string;
  readonly operationId: string;
  readonly inventoryItemId: string;
  readonly quantityMilli: number;
};

const isStateMechanism: Readonly<Record<MovementPrimitive, boolean>> = {
  INCOMING: false,
  TRANSFER: false,
  OUTGOING: false,
  COMMISSION: true,
  DECOMMISSION: true,
};

function holder(
  locationId: string | null,
  locationName: string | null,
  personId: string | null,
): AutofillOperationRecord['source'] {
  return locationId === null || locationName === null
    ? null
    : { locationId, locationName, personId };
}

function toRecord(
  row: OperationRow,
  lines: AutofillOperationRecord['lines'],
): AutofillOperationRecord {
  const source = holder(row.sourceLocationId, row.sourceLocationName, row.sourcePersonId);
  const destination = holder(
    row.destinationLocationId,
    row.destinationLocationName,
    row.destinationPersonId,
  );
  return {
    id: row.id,
    operationTypeId: row.operationTypeId,
    operationTypeName: row.operationTypeName,
    primitive: row.primitive,
    state: row.state,
    operationDate: row.operationDate,
    createdAt: row.createdAt,
    // A state mechanism keeps its holder on both sides; the source names it once.
    source: isStateMechanism[row.primitive] ? (source ?? destination) : source,
    destination: isStateMechanism[row.primitive] ? null : destination,
    lines,
  };
}

/** Reads the operations of a document, saved autofill choices and the last source operation. */
export class SqliteTemplateAutofillReader implements TemplateAutofillReader {
  public constructor(private readonly sqlite: BetterSqlite3.Database) {}

  public documentSources(documentId: string) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const document = this.sqlite
          .prepare('SELECT document_date AS documentDate FROM documents WHERE id = ?')
          .get(documentId) as { readonly documentDate: string | null } | undefined;
        if (!document) return null;
        const operations = this.sqlite
          .prepare(
            `SELECT operations.id,
                    operations.operation_type_id AS operationTypeId,
                    operation_types.name AS operationTypeName,
                    operation_types.primitive AS primitive,
                    operations.state,
                    operations.operation_date AS operationDate,
                    operations.created_at AS createdAt,
                    operations.source_location_id AS sourceLocationId,
                    source_location.name AS sourceLocationName,
                    operations.source_person_id AS sourcePersonId,
                    operations.destination_location_id AS destinationLocationId,
                    destination_location.name AS destinationLocationName,
                    operations.destination_person_id AS destinationPersonId
             FROM operations
             JOIN operation_types ON operation_types.id = operations.operation_type_id
             LEFT JOIN locations AS source_location
               ON source_location.id = operations.source_location_id
             LEFT JOIN locations AS destination_location
               ON destination_location.id = operations.destination_location_id
             WHERE operations.document_id = ?
             ORDER BY operations.created_at, operations.id`,
          )
          .all(documentId) as OperationRow[];
        const lines = this.sqlite
          .prepare(
            `SELECT id,
                    operation_id AS operationId,
                    inventory_item_id AS inventoryItemId,
                    quantity_milli AS quantityMilli
             FROM operation_lines
             WHERE operation_id IN (SELECT value FROM json_each(?))
             ORDER BY created_at, id`,
          )
          .all(JSON.stringify(operations.map((operation) => operation.id))) as LineRow[];
        const linesByOperation = new Map<string, LineRow[]>();
        for (const line of lines) {
          const operationLines = linesByOperation.get(line.operationId) ?? [];
          operationLines.push(line);
          linesByOperation.set(line.operationId, operationLines);
        }
        return {
          documentDate: document.documentDate,
          operations: operations.map((operation) =>
            toRecord(
              operation,
              (linesByOperation.get(operation.id) ?? []).map(
                ({ id, inventoryItemId, quantityMilli }) => ({
                  id,
                  inventoryItemId,
                  quantityMilli,
                }),
              ),
            ),
          ),
        };
      },
    });
  }

  public savedChoices(input: { templateId: string }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () =>
        this.sqlite
          .prepare(
            `SELECT role_sides.operation_type_id AS operationTypeId,
                    'ROLE' AS kind,
                    role_sides.role_id AS target,
                    role_sides.side AS value
             FROM document_template_role_sides AS role_sides
             JOIN document_template_roles AS roles ON roles.id = role_sides.role_id
             WHERE roles.template_id = ?
             UNION ALL
             SELECT operation_type_id, 'FIELD', field_name, source
             FROM document_template_field_sources
             WHERE template_id = ?`,
          )
          .all(input.templateId, input.templateId) as {
          operationTypeId: string;
          kind: 'ROLE' | 'FIELD';
          target: string;
          value: string;
        }[],
    });
  }

  public lastSourceOperation(input: { templateId: string; documentId: string }) {
    return readOrStorageFailure({
      sqlite: this.sqlite,
      read: () => {
        const row = this.sqlite
          .prepare(
            `SELECT links.operation_id AS operationId
             FROM generated_documents AS files
             LEFT JOIN generated_document_operations AS links
               ON links.generated_document_id = files.id
             WHERE files.template_id = ? AND files.document_id = ?
             ORDER BY files.created_at DESC, files.id DESC
             LIMIT 1`,
          )
          .get(input.templateId, input.documentId) as
          { readonly operationId: string | null } | undefined;
        return row?.operationId ?? null;
      },
    });
  }
}
