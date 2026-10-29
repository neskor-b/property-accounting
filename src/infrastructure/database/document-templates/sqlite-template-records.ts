import type BetterSqlite3 from 'better-sqlite3';
import type {
  TemplateFieldCaseSetting,
  TemplateFieldKind,
  TemplateFieldKindSetting,
  TemplateFieldRoleSetting,
  TemplateRole,
} from '../../../domain/document-templates';

import type {
  StoredTemplate,
  TemplateListSource,
  TemplateSummary,
} from '../../../application/document-templates/ports';

const templateColumns = `
  id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes,
  source_sha256 AS sourceSha256,
  created_at AS createdAt, updated_at AS updatedAt`;

/** Reads stored template records without a transaction or failure mapping. */
export function templateFind(
  transaction: BetterSqlite3.Database,
  input: { id: string },
): StoredTemplate | null {
  const row = transaction
    .prepare(`SELECT ${templateColumns} FROM document_templates WHERE id = ?`)
    .get(input.id) as StoredTemplate | undefined;
  return row ? { ...row, sourceBytes: new Uint8Array(row.sourceBytes) } : null;
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateFindSummary(
  transaction: BetterSqlite3.Database,
  input: { id: string },
): TemplateSummary | null {
  return (
    (transaction
      .prepare(
        `SELECT id, name, source_file_name AS sourceFileName,
      source_sha256 AS sourceSha256, created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates WHERE id = ?`,
      )
      .get(input.id) as TemplateSummary | undefined) ?? null
  );
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateList(transaction: BetterSqlite3.Database): readonly TemplateListSource[] {
  const rows = transaction
    .prepare(
      `SELECT
      id, name, source_file_name AS sourceFileName, source_bytes AS sourceBytes, source_sha256 AS sourceSha256,
      created_at AS createdAt, updated_at AS updatedAt,
      (SELECT COUNT(*) FROM generated_documents WHERE template_id = document_templates.id) AS generatedCount
      FROM document_templates ORDER BY updated_at DESC, id`,
    )
    .all() as TemplateListSource[];
  return rows.map((row) => ({ ...row, sourceBytes: new Uint8Array(row.sourceBytes) }));
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateListFieldKinds(
  transaction: BetterSqlite3.Database,
  input: { templateId: string },
): readonly TemplateFieldKindSetting[] {
  const rows = transaction
    .prepare(
      `SELECT list_name AS listName, field_name AS name, kind, NULL AS attributeId
        FROM document_template_field_kinds WHERE template_id = ?
      UNION ALL
      SELECT list_name, field_name, 'PERSON_ATTRIBUTE', attribute_id
        FROM document_template_person_attribute_fields WHERE template_id = ?
      UNION ALL
      SELECT list_name, field_name,
        CASE attribute
          WHEN 'CATEGORY' THEN 'INVENTORY_CATEGORY'
          WHEN 'SERVICE_START' THEN 'INVENTORY_SERVICE_START'
          WHEN 'SERVICE_TERM' THEN 'INVENTORY_SERVICE_TERM'
        END, NULL
        FROM document_template_inventory_attribute_fields WHERE template_id = ?
      UNION ALL
      SELECT list_name, field_name, 'OPERATION_QUANTITY', NULL
        FROM document_template_operation_quantity_fields WHERE template_id = ?
      ORDER BY listName, name`,
    )
    .all(input.templateId, input.templateId, input.templateId, input.templateId) as {
    listName: string;
    name: string;
    kind: TemplateFieldKind;
    attributeId: string | null;
  }[];
  const standard = rows.map((row): TemplateFieldKindSetting => {
    const address = { list: row.listName === '' ? null : row.listName, name: row.name };
    return row.attributeId === null
      ? {
          ...address,
          kind: row.kind as Exclude<TemplateFieldKind, 'TEXT' | 'PERSON_ATTRIBUTE' | 'COMPUTED'>,
        }
      : { ...address, kind: 'PERSON_ATTRIBUTE', attributeId: row.attributeId };
  });
  const computed = transaction
    .prepare(
      'SELECT list_name AS listName, field_name AS name, computation_json AS computationJson FROM document_template_computed_fields WHERE template_id = ? ORDER BY list_name, field_name',
    )
    .all(input.templateId) as { listName: string; name: string; computationJson: string }[];
  return [
    ...standard,
    ...computed.map((row): TemplateFieldKindSetting => ({
      list: row.listName === '' ? null : row.listName,
      name: row.name,
      kind: 'COMPUTED',
      computation: JSON.parse(
        row.computationJson,
      ) as import('../../../domain/document-templates').Computation,
    })),
  ];
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateListFieldCases(
  transaction: BetterSqlite3.Database,
  input: { templateId: string },
): readonly TemplateFieldCaseSetting[] {
  const rows = transaction
    .prepare(
      `SELECT list_name AS listName, field_name AS name, grammatical_case AS grammaticalCase
      FROM document_template_field_cases WHERE template_id = ? ORDER BY list_name, field_name`,
    )
    .all(input.templateId) as {
    listName: string;
    name: string;
    grammaticalCase: TemplateFieldCaseSetting['grammaticalCase'];
  }[];
  return rows.map((row) => ({
    list: row.listName === '' ? null : row.listName,
    name: row.name,
    grammaticalCase: row.grammaticalCase,
  }));
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateListRoles(
  transaction: BetterSqlite3.Database,
  input: { templateId: string },
): readonly TemplateRole[] {
  const rows = transaction
    .prepare(
      `SELECT id, list_name AS listName, name
      FROM document_template_roles WHERE template_id = ? ORDER BY created_at, rowid`,
    )
    .all(input.templateId) as { id: string; listName: string; name: string }[];
  return rows.map((row) => ({
    id: row.id,
    list: row.listName === '' ? null : row.listName,
    name: row.name,
  }));
}

/** Reads stored template records without a transaction or failure mapping. */
export function templateListFieldRoles(
  transaction: BetterSqlite3.Database,
  input: { templateId: string },
): readonly TemplateFieldRoleSetting[] {
  const rows = transaction
    .prepare(
      `SELECT list_name AS listName, field_name AS name, role_id AS roleId
      FROM document_template_field_roles WHERE template_id = ? ORDER BY list_name, field_name`,
    )
    .all(input.templateId) as { listName: string; name: string; roleId: string }[];
  return rows.map((row) => ({
    list: row.listName === '' ? null : row.listName,
    name: row.name,
    roleId: row.roleId,
  }));
}
