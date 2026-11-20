import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { WORKING_SOURCE, type MergeRow } from '../../src/domain/data-merge/merge-model';
import type { ResolvedMerge } from '../../src/domain/data-merge/resolve-merge';
import { openDatabase, type DatabaseContext } from '../../src/infrastructure/database/connection';
import { mergeRegistry } from '../../src/infrastructure/database/data-merge/merge-registry';
import { SqliteMergeStore } from '../../src/infrastructure/database/data-merge/sqlite-merge-store';

const opened: DatabaseContext[] = [];

afterEach(() => {
  while (opened.length > 0) {
    opened.pop()!.close();
  }
});

function setup() {
  const database = openDatabase(':memory:');
  opened.push(database);
  const { sqlite } = database;
  const store = new SqliteMergeStore(sqlite);
  const apply = (resolved: Partial<ResolvedMerge>) =>
    sqlite.transaction(() =>
      store.apply(sqlite, {
        writes: [],
        deletes: [],
        aliases: [],
        summary: { added: 0, replaced: 0, aliased: 0, identical: 0 },
        warnings: [],
        ...resolved,
      }),
    )();
  return { sqlite, store, apply };
}

const stamp = '2026-01-01T00:00:00.000Z';

function location(id: string, name = id): MergeRow {
  return { id, name, is_active: 1, created_at: stamp, updated_at: stamp };
}

function item(id: string, nomenclature = id): MergeRow {
  return {
    id,
    nomenclature_number: nomenclature,
    name: id,
    unit: 'шт',
    unit_price_minor: 100,
    book_id: null,
    sheet: null,
    is_active: 1,
    created_at: stamp,
    updated_at: stamp,
    inventory_number: null,
  };
}

function rows(sqlite: BetterSqlite3.Database, table: string): Record<string, unknown>[] {
  return sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<string, unknown>[];
}

function seedOperation(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    INSERT INTO operation_types (id, name, primitive) VALUES ('type', 'Надходження', 'INCOMING');
    INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
      VALUES ('I1', '1', 'Стіл', 'шт', 100);
    INSERT INTO operations (id, operation_type_id, state, operation_date)
      VALUES ('O1', 'type', 'DRAFT', '2026-01-01');
    INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
      VALUES ('line-1', 'O1', 'I1', 1000), ('line-2', 'O1', 'I1', 2000);
  `);
}

describe('SqliteMergeStore.readWorking', () => {
  it('returns every registered table including BLOB columns as bytes', () => {
    const { sqlite, store } = setup();
    sqlite
      .prepare(
        `INSERT INTO document_templates (id, name, source_file_name, source_bytes, source_sha256, created_at, updated_at)
         VALUES ('T1', 'Шаблон', 'a.docx', ?, 'sha', ?, ?)`,
      )
      .run(Buffer.from([1, 2, 3]), stamp, stamp);

    const source = store.readWorking();
    const registered = mergeRegistry.aggregates.flatMap((aggregate) => [
      aggregate.root,
      ...aggregate.children.map((link) => link.table),
    ]);

    expect(source.id).toBe(WORKING_SOURCE);
    expect(Object.keys(source.tables).sort()).toEqual([...registered].sort());
    const template = source.tables['document_templates']!.find((row) => row['id'] === 'T1')!;
    const bytes = template['source_bytes'];
    expect(Object.getPrototypeOf(bytes)).toBe(Uint8Array.prototype);
    expect(Array.from(bytes as Uint8Array)).toEqual([1, 2, 3]);
  });

  it('never reads the excluded tables', () => {
    const { store } = setup();
    expect(Object.keys(store.readWorking().tables)).not.toContain('balances');
    expect(Object.keys(store.readWorking().tables)).not.toContain('app_metadata');
  });
});

describe('SqliteMergeStore.apply', () => {
  it('apply inserts a fresh item with its category link', () => {
    const { sqlite, apply } = setup();
    sqlite.exec(`INSERT INTO inventory_categories (id, name) VALUES ('cat', 'Меблі')`);

    apply({
      writes: [
        {
          ref: { root: 'inventory_items', id: 'I1' },
          rows: {
            inventory_items: [item('I1')],
            inventory_item_categories: [{ inventory_item_id: 'I1', category_id: 'cat' }],
            inventory_item_sources: [],
            inventory_document_links: [],
          },
        },
      ],
    });

    expect(rows(sqlite, 'inventory_items')).toMatchObject([
      { id: 'I1', nomenclature_number: 'I1' },
    ]);
    expect(rows(sqlite, 'inventory_item_categories')).toEqual([
      { inventory_item_id: 'I1', category_id: 'cat' },
    ]);
  });

  it('apply replaces a changed location and keeps unrelated rows', () => {
    const { sqlite, apply } = setup();
    sqlite.exec(`
      INSERT INTO locations (id, name, created_at, updated_at) VALUES
        ('L1', 'Склад', '${stamp}', '${stamp}'),
        ('L2', 'Кабінет', '${stamp}', '${stamp}');
    `);

    apply({
      writes: [
        {
          ref: { root: 'locations', id: 'L1' },
          rows: {
            locations: [{ ...location('L1', 'Склад №2'), updated_at: '2026-02-02T00:00:00.000Z' }],
            location_person_assignments: [],
          },
        },
      ],
    });

    expect(rows(sqlite, 'locations')).toMatchObject([
      { id: 'L1', name: 'Склад №2', updated_at: '2026-02-02T00:00:00.000Z' },
      { id: 'L2', name: 'Кабінет', updated_at: stamp },
    ]);
  });

  it('apply replaces children: a removed operation line disappears', () => {
    const { sqlite, store, apply } = setup();
    seedOperation(sqlite);
    const working = store.readWorking().tables;

    apply({
      writes: [
        {
          ref: { root: 'operations', id: 'O1' },
          rows: {
            operations: working['operations']!,
            operation_lines: working['operation_lines']!.filter((line) => line['id'] === 'line-1'),
            operation_line_service_origins: [],
            operation_basis_documents: [],
            operation_tags: [],
          },
        },
      ],
    });

    expect(rows(sqlite, 'operation_lines')).toMatchObject([{ id: 'line-1' }]);
    expect(rows(sqlite, 'operations')).toMatchObject([{ id: 'O1' }]);
  });

  it('alias rewrites references in working rows and in written rows and deletes the loser', () => {
    const { sqlite, store, apply } = setup();
    sqlite.exec(`
      INSERT INTO locations (id, name, created_at, updated_at) VALUES
        ('L1', 'Склад', '${stamp}', '${stamp}'),
        ('L2', 'Склад (основний)', '${stamp}', '${stamp}');
      INSERT INTO responsible_people (id, name) VALUES ('P1', 'Іваненко');
      INSERT INTO location_person_assignments (location_id, person_id) VALUES ('L1', 'P1');
      INSERT INTO operation_types (id, name, primitive) VALUES ('type', 'Надходження', 'INCOMING');
      INSERT INTO operations (id, operation_type_id, state, operation_date, source_location_id)
        VALUES ('O1', 'type', 'DRAFT', '2026-01-01', 'L1');
    `);
    const fresh = {
      ...store.readWorking().tables['operations']![0]!,
      id: 'O2',
    };

    apply({
      aliases: [{ root: 'locations', from: 'L1', to: 'L2' }],
      deletes: [{ root: 'locations', id: 'L1' }],
      writes: [
        {
          ref: { root: 'operations', id: 'O2' },
          rows: {
            operations: [fresh],
            operation_lines: [],
            operation_line_service_origins: [],
            operation_basis_documents: [],
            operation_tags: [],
          },
        },
      ],
    });

    expect(rows(sqlite, 'locations').map((row) => row['id'])).toEqual(['L2']);
    expect(rows(sqlite, 'location_person_assignments')).toEqual([]);
    expect(rows(sqlite, 'operations').map((row) => [row['id'], row['source_location_id']])).toEqual(
      [
        ['O1', 'L2'],
        ['O2', 'L2'],
      ],
    );
    expect(store.checkReferences(sqlite)).toEqual([]);
  });

  it('alias that would duplicate a link row drops the duplicate instead of failing', () => {
    const { sqlite, store, apply } = setup();
    sqlite.exec(`
      INSERT INTO locations (id, name, created_at, updated_at) VALUES ('L1', 'А', '${stamp}', '${stamp}');
      INSERT INTO responsible_people (id, name) VALUES ('P1', 'Один'), ('P2', 'Той самий');
      INSERT INTO location_person_assignments (location_id, person_id) VALUES ('L1', 'P1'), ('L1', 'P2');
    `);

    apply({
      aliases: [{ root: 'responsible_people', from: 'P1', to: 'P2' }],
      deletes: [{ root: 'responsible_people', id: 'P1' }],
    });

    expect(rows(sqlite, 'location_person_assignments')).toEqual([
      { location_id: 'L1', person_id: 'P2' },
    ]);
    expect(store.checkReferences(sqlite)).toEqual([]);
  });

  it('deferred keys allow inserting a document before its status row in the same apply', () => {
    const { sqlite, store, apply } = setup();
    const document: MergeRow = {
      id: 'D1',
      document_type_id: 'T1',
      number: '7',
      document_date: '2026-01-01',
      status_id: 'S1',
      register_id: null,
      register_entry_number: null,
      registered_on: null,
      is_signed: 0,
      note: null,
      created_at: stamp,
      updated_at: stamp,
    };

    apply({
      writes: [
        {
          ref: { root: 'documents', id: 'D1' },
          rows: { documents: [document], document_links: [], document_tags: [] },
        },
        {
          ref: { root: 'document_types', id: 'T1' },
          rows: {
            document_types: [
              {
                id: 'T1',
                name: 'Акт',
                causes_movement: 1,
                requires_number: 1,
                requires_document_date: 1,
                requires_register: 0,
                requires_register_entry_number: 0,
                is_active: 1,
                created_at: stamp,
                updated_at: stamp,
              },
            ],
            document_type_statuses: [
              {
                document_type_id: 'T1',
                status_id: 'S1',
                sort_order: 0,
                is_final: 0,
                created_at: stamp,
                updated_at: stamp,
              },
            ],
          },
        },
        {
          ref: { root: 'statuses', id: 'S1' },
          rows: {
            statuses: [
              { id: 'S1', name: 'Оформлено', is_active: 1, created_at: stamp, updated_at: stamp },
            ],
          },
        },
      ],
    });

    expect(rows(sqlite, 'documents')).toMatchObject([{ id: 'D1', status_id: 'S1' }]);
    expect(store.checkReferences(sqlite)).toEqual([]);
  });

  it('writes to existing rows go first so a new row can take a freed unique value', () => {
    const { sqlite, apply } = setup();
    sqlite.exec(
      `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
       VALUES ('W1', '1042', 'Стіл', 'шт', 100)`,
    );

    apply({
      writes: [
        { ref: { root: 'inventory_items', id: 'C1' }, rows: emptyItemRows(item('C1', '1042')) },
        { ref: { root: 'inventory_items', id: 'W1' }, rows: emptyItemRows(item('W1', '1044')) },
      ],
    });

    expect(
      rows(sqlite, 'inventory_items').map((row) => [row['id'], row['nomenclature_number']]),
    ).toEqual([
      ['W1', '1044'],
      ['C1', '1042'],
    ]);
  });

  it('apply never writes to balances', () => {
    const { sqlite, apply } = setup();
    seedOperation(sqlite);
    sqlite.exec(
      `INSERT INTO locations (id, name, created_at, updated_at) VALUES ('L1', 'Склад', '${stamp}', '${stamp}');
       INSERT INTO balances (inventory_item_id, location_id, quantity_milli) VALUES ('I1', 'L1', 1000)`,
    );
    const before = rows(sqlite, 'balances');

    apply({
      writes: [
        { ref: { root: 'inventory_items', id: 'I1' }, rows: emptyItemRows(item('I1', 'changed')) },
      ],
    });

    expect(rows(sqlite, 'balances')).toEqual(before);
  });
});

describe('SqliteMergeStore.checkReferences', () => {
  it('is empty for a consistent database', () => {
    const { sqlite, store } = setup();
    seedOperation(sqlite);
    expect(store.checkReferences(sqlite)).toEqual([]);
  });

  it('checkReferences reports a dangling reference', () => {
    const { sqlite, store } = setup();
    sqlite.pragma('foreign_keys = OFF');
    sqlite.exec(
      `INSERT INTO location_person_assignments (location_id, person_id) VALUES ('ghost', 'nobody')`,
    );
    sqlite.pragma('foreign_keys = ON');

    const problems = store.checkReferences(sqlite);

    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain('location_person_assignments');
  });
});

function emptyItemRows(row: MergeRow) {
  return {
    inventory_items: [row],
    inventory_item_categories: [],
    inventory_item_sources: [],
    inventory_document_links: [],
  };
}

describe('SqliteMergeStore with nested composite children', () => {
  function seedTypes(sqlite: BetterSqlite3.Database): void {
    sqlite.exec(`
      INSERT INTO document_types (id, name) VALUES ('DT1', 'Акт');
      INSERT INTO operation_types (id, name, primitive)
        VALUES ('OT1', 'Тип 1', 'INCOMING'), ('OT2', 'Тип 2', 'OUTGOING');
      INSERT INTO operation_type_basis_groups (operation_type_id, id, name)
        VALUES ('OT1', 'G1', 'Група 1'), ('OT2', 'G2', 'Група 2');
      INSERT INTO operation_type_basis_group_types (operation_type_id, group_id, document_type_id)
        VALUES ('OT1', 'G1', 'DT1');
    `);
    sqlite.exec(`
      INSERT INTO document_types (id, name) VALUES ('DT2', 'Накладна');
      INSERT INTO operation_type_basis_group_types (operation_type_id, group_id, document_type_id)
        VALUES ('OT2', 'G2', 'DT2');
    `);
  }

  it('deleting an aggregate removes every level of its children and no other aggregate rows', () => {
    const { sqlite, apply } = setup();
    seedTypes(sqlite);

    apply({ deletes: [{ root: 'operation_types', id: 'OT1' }] });

    expect(rows(sqlite, 'operation_types').map((row) => row['id'])).toEqual(['OT2']);
    expect(rows(sqlite, 'operation_type_basis_groups').map((row) => row['id'])).toEqual(['G2']);
    expect(rows(sqlite, 'operation_type_basis_group_types')).toMatchObject([
      { operation_type_id: 'OT2', group_id: 'G2', document_type_id: 'DT2' },
    ]);
  });

  it('replacing an aggregate swaps its nested children and leaves the others alone', () => {
    const { sqlite, store, apply } = setup();
    seedTypes(sqlite);
    const working = store.readWorking().tables;

    apply({
      writes: [
        {
          ref: { root: 'operation_types', id: 'OT1' },
          rows: {
            operation_types: working['operation_types']!.filter((row) => row['id'] === 'OT1'),
            operation_type_document_types: [],
            operation_type_basis_groups: [
              ...working['operation_type_basis_groups']!.filter((row) => row['id'] === 'G1'),
              { operation_type_id: 'OT1', id: 'G3', name: 'Нова група' },
            ],
            operation_type_basis_group_types: [
              { operation_type_id: 'OT1', group_id: 'G3', document_type_id: 'DT1' },
            ],
          },
        },
      ],
    });

    expect(rows(sqlite, 'operation_type_basis_groups').map((row) => row['id'])).toEqual([
      'G2',
      'G1',
      'G3',
    ]);
    expect(
      rows(sqlite, 'operation_type_basis_group_types').map((row) => [
        row['operation_type_id'],
        row['group_id'],
      ]),
    ).toEqual([
      ['OT2', 'G2'],
      ['OT1', 'G3'],
    ]);
    expect(store.checkReferences(sqlite)).toEqual([]);
  });
});
