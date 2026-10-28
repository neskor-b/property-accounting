import type BetterSqlite3 from 'better-sqlite3';

/**
 * The accounting configuration the schema seeded before item 12a. The production database starts
 * empty (decision 93): type and status names are the user's paper artifacts,
 * not universal values. Tests that need the set as a backdrop
 * create it themselves through this fixture.
 */
const configurationSql = `
  INSERT INTO operation_types (id, name, primitive)
  VALUES
    ('opening', 'Початковий залишок', 'INCOMING'),
    ('receipt-external', 'Надходження ззовні', 'INCOMING'),
    ('issue-to-unit', 'Видача в підрозділ', 'TRANSFER'),
    ('transfer-to-other-unit', 'Передача іншій частині', 'OUTGOING'),
    ('write-off', 'Списання', 'OUTGOING'),
    ('issue-consumables', 'Видача розхідників', 'OUTGOING');

  INSERT INTO document_types (
    id, name, causes_movement,
    requires_number, requires_document_date,
    requires_register, requires_register_entry_number
  ) VALUES
    ('expense-invoice', 'Видаткова накладна', 1, 1, 1, 1, 1),
    ('demand-invoice', 'Накладна-вимога', 1, 1, 1, 1, 1),
    ('request', 'Заявка', 0, 1, 1, 1, 1),
    ('transfer-act', 'Акт приймання-передачі', 1, 1, 1, 1, 1),
    ('write-off-act', 'Акт списання', 1, 1, 1, 1, 1),
    ('distribution-sheet', 'Роздавальна відомість', 1, 1, 1, 0, 0);

  INSERT INTO statuses (id, name) VALUES
    ('drafted', 'Оформлено'),
    ('handed-over', 'Передано'),
    ('returned', 'Повернуто'),
    ('closed', 'Закрито');

  INSERT INTO document_type_statuses (document_type_id, status_id, sort_order, is_final)
  SELECT document_types.id, route.status_id, route.sort_order, route.is_final
  FROM document_types
  CROSS JOIN (
    SELECT 'drafted' AS status_id, 0 AS sort_order, 0 AS is_final
    UNION ALL SELECT 'handed-over', 1, 0
    UNION ALL SELECT 'returned', 2, 0
    UNION ALL SELECT 'closed', 3, 1
  ) AS route
  WHERE document_types.id IN (
    'expense-invoice', 'demand-invoice', 'request',
    'transfer-act', 'write-off-act', 'distribution-sheet'
  );

  INSERT INTO operation_type_document_types (operation_type_id, document_type_id, is_required) VALUES
    ('receipt-external', 'expense-invoice', 1),
    ('receipt-external', 'transfer-act', 0),
    ('issue-to-unit', 'demand-invoice', 1),
    ('transfer-to-other-unit', 'transfer-act', 1),
    ('write-off', 'write-off-act', 1),
    ('issue-consumables', 'distribution-sheet', 1);
`;

export function seedConfiguration(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(configurationSql);
}
