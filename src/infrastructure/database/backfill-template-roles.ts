import type BetterSqlite3 from 'better-sqlite3';

type UnboundField = { templateId: string; listName: string; fieldName: string };

const unboundPersonFields = `
  SELECT template_id AS templateId, list_name AS listName, field_name AS fieldName FROM (
    SELECT template_id, list_name, field_name FROM document_template_field_kinds WHERE kind = 'RESPONSIBLE_PERSON'
    UNION ALL
    SELECT template_id, list_name, field_name FROM document_template_person_attribute_fields
  ) AS person_fields
  WHERE NOT EXISTS (
    SELECT 1 FROM document_template_field_roles AS bound
    WHERE bound.template_id = person_fields.template_id
      AND bound.list_name = person_fields.list_name AND bound.field_name = person_fields.field_name)
  ORDER BY template_id, list_name, field_name`;

/**
 * Templates imported before roles existed get them: every person field its own role. Inventory fields
 * take no role, so roles of that kind left by an earlier build are removed together with their bindings;
 * the inventory fields keep their kinds. Only unbound fields are touched, so repeating the run changes nothing.
 */
export function backfillTemplateRoles(input: {
  sqlite: BetterSqlite3.Database;
  createId: () => string;
  now: () => string;
}): void {
  const { sqlite } = input;
  sqlite.transaction(() => {
    sqlite.prepare("DELETE FROM document_template_field_roles WHERE role_id IN (SELECT id FROM document_template_roles WHERE kind <> 'PERSON')").run();
    sqlite.prepare("DELETE FROM document_template_roles WHERE kind <> 'PERSON'").run();
    const person = sqlite.prepare(unboundPersonFields).all() as UnboundField[];
    if (person.length === 0) return;

    const takenNames = new Set<string>();
    const scopeKey = (field: { templateId: string; listName: string }, folded: string): string =>
      JSON.stringify([field.templateId, field.listName, folded]);
    const existing = sqlite.prepare('SELECT template_id AS templateId, list_name AS listName, name_folded AS folded FROM document_template_roles')
      .all() as { templateId: string; listName: string; folded: string }[];
    for (const role of existing) takenNames.add(scopeKey(role, role.folded));

    const insertRole = sqlite.prepare(`INSERT INTO document_template_roles (id, template_id, list_name, name, name_folded, kind, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const bindField = sqlite.prepare('INSERT INTO document_template_field_roles (template_id, list_name, field_name, role_id) VALUES (?, ?, ?, ?)');
    const createdAt = input.now();

    const createRole = (scope: { templateId: string; listName: string }, wanted: string): string => {
      let name = wanted;
      for (let suffix = 2; takenNames.has(scopeKey(scope, name.toLocaleLowerCase('uk-UA'))); suffix += 1) {
        name = `${wanted} ${suffix}`;
      }
      const folded = name.toLocaleLowerCase('uk-UA');
      takenNames.add(scopeKey(scope, folded));
      const id = input.createId();
      insertRole.run(id, scope.templateId, scope.listName, name, folded, 'PERSON', createdAt);
      return id;
    };

    for (const field of person) {
      bindField.run(field.templateId, field.listName, field.fieldName, createRole(field, field.fieldName));
    }
  })();
}
