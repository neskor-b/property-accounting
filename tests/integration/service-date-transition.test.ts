import BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLegacySchema } from '../support/service-date-legacy-database';
import { createSchema5Database } from '../support/schema-5-database';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { SqliteServiceDateTransitionRepository } from '../../src/infrastructure/database/data/sqlite-service-date-transition';
import { TransitionServiceDateShares } from '../../src/application/data/transition-service-date-shares';
import { SqliteOperationJournal } from '../../src/infrastructure/database/operations/sqlite-operation-journal';
import { transitionServiceDateSource } from '../maintenance/service-date-transition-source';
import {
  decodeBackupContainer,
  encodeBackupContainer,
} from '../../src/infrastructure/backup/backup-container';

const databases: BetterSqlite3.Database[] = [];
const folders: string[] = [];
afterEach(() => {
  for (const sqlite of databases.splice(0)) if (sqlite.open) sqlite.close();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function database(path = ':memory:') {
  const sqlite = new BetterSqlite3(path);
  databases.push(sqlite);
  sqlite.pragma('foreign_keys = ON');
  return sqlite;
}
function legacy(path?: string) {
  const sqlite = database(path);
  createLegacySchema(sqlite);
  sqlite.exec(`
    INSERT INTO inventory_items(id, inventory_number, name, unit, unit_price_minor) VALUES ('i', '1816016681', 'Майно', 'шт.', 100);
    INSERT INTO locations(id,name) VALUES ('a','НБЦПдоСД'),('b','Інше місце');
    INSERT INTO responsible_people(id,name) VALUES ('p','Счастний Вадим Русланович');
    INSERT INTO operation_types(id,name,primitive) VALUES ('in','Надходження','INCOMING'),('c','Введення','COMMISSION'),('t','Переміщення','TRANSFER');
    INSERT INTO statuses(id,name) VALUES ('s','Статус');
    INSERT INTO document_types(id,name) VALUES ('dt','Акт');
    INSERT INTO document_type_statuses(document_type_id,status_id,sort_order) VALUES ('dt','s',0);
    INSERT INTO documents(id,document_type_id,status_id,number,document_date,note) VALUES ('doc','dt','s','7','2026-09-28','Історія');
  `);
  const operation = sqlite.prepare(
    `INSERT INTO operations(id,operation_type_id,state,operation_date,document_id,source_location_id,source_person_id,destination_location_id,destination_person_id,posted_at,created_at,updated_at) VALUES (?,?,'POSTED',?,'doc',?,?,?,?,?,?,?)`,
  );
  const line = sqlite.prepare(
    `INSERT INTO operation_lines(id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at) VALUES (?,?,'i',?,?,?)`,
  );
  operation.run('in', 'in', '2026-09-27', null, null, 'a', 'p', '01', '01', '01');
  line.run('in-l', 'in', null, 2_351_000, '01');
  for (const [id, quantity, time] of [
    ['c1', 1_315_000, '02'],
    ['c2', 40_000, '03'],
    ['c3', 996_000, '04'],
  ] as const) {
    operation.run(id, 'c', '2026-09-28', 'a', 'p', 'a', 'p', time, time, time);
    line.run(`${id}-l`, id, null, quantity, time);
  }
  operation.run('t1', 't', '2026-10-07', 'a', 'p', 'b', 'p', '05', '05', '05');
  line.run('t1-l', 't1', 'c2', 40_000, '05');
  operation.run('t2', 't', '2026-10-07', 'b', 'p', 'a', 'p', '06', '06', '06');
  line.run('t2-l', 't2', 'c2', 40_000, '06');
  sqlite.exec(
    `INSERT INTO balances(inventory_item_id,location_id,responsible_person_id,service_operation_id,quantity_milli,updated_at) VALUES ('i','a','p',NULL,0,'06'),('i','a','p','c1',1315000,'06'),('i','a','p','c2',40000,'06'),('i','a','p','c3',996000,'06'),('i','b','p','c2',0,'06');`,
  );
  return sqlite;
}
function execute(sqlite: BetterSqlite3.Database) {
  return new TransitionServiceDateShares(
    new SqliteTransactionRunner(sqlite),
    new SqliteServiceDateTransitionRepository(),
  ).execute();
}
function rows(sqlite: BetterSqlite3.Database, table: string) {
  return sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
}
function draft(sqlite: BetterSqlite3.Database) {
  sqlite.exec(`INSERT INTO operations(id,operation_type_id,state,operation_date,source_location_id,source_person_id,destination_location_id,destination_person_id,created_at,updated_at) VALUES ('draft','t','DRAFT','2026-10-07','a','p','b','p','07','07');
    INSERT INTO operation_lines(id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at) VALUES ('draft-1','draft','i','c1',1000,'07'),('draft-2','draft','i','c3',2000,'08');`);
}
function schema(sqlite: BetterSqlite3.Database) {
  return sqlite
    .prepare(
      `SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name`,
    )
    .all();
}
function folder() {
  const path = mkdtempSync(join(tmpdir(), 'service-transition-'));
  folders.push(path);
  return path;
}

describe('controlled service-date transition', () => {
  it('merges the control share to 2351000 while preserving posted history, documents and schema parity', async () => {
    const sqlite = legacy();
    const headers = rows(sqlite, 'operations');
    const posted = rows(sqlite, 'operation_lines');
    const documents = rows(sqlite, 'documents');
    expect(await execute(sqlite)).toMatchObject({
      ok: true,
      value: { status: 'CONVERTED', operationCount: 6 },
    });
    expect(sqlite.prepare(`SELECT value FROM app_metadata WHERE key='schema_stamp'`).get()).toEqual(
      { value: '5' },
    );
    expect(
      sqlite
        .prepare(`SELECT quantity_milli,served_since FROM balances WHERE quantity_milli>0`)
        .all(),
    ).toEqual([{ quantity_milli: 2_351_000, served_since: '2026-09-28' }]);
    expect(rows(sqlite, 'operations')).toEqual(headers);
    expect(
      rows(sqlite, 'operation_lines').map((row) => {
        const { served_since: ignored, ...original } = row as Record<string, unknown>;
        void ignored;
        return original;
      }),
    ).toEqual(posted);
    expect(rows(sqlite, 'documents')).toEqual(documents);
    const fresh = database();
    createSchema5Database(fresh);
    expect(schema(sqlite)).toEqual(schema(fresh));
  });
  it('duplicate draft dates merge preserving origins and both launch deletion protections', async () => {
    const sqlite = legacy();
    draft(sqlite);
    expect((await execute(sqlite)).ok).toBe(true);
    expect(
      sqlite
        .prepare(
          `SELECT id,quantity_milli,served_since FROM operation_lines WHERE operation_id='draft'`,
        )
        .all(),
    ).toEqual([{ id: 'draft-1', quantity_milli: 3000, served_since: '2026-09-28' }]);
    expect(
      sqlite
        .prepare(
          `SELECT original_line_id,operation_line_id,service_operation_id,quantity_milli,created_at FROM operation_line_service_origins ORDER BY original_line_id`,
        )
        .all(),
    ).toEqual([
      {
        original_line_id: 'draft-1',
        operation_line_id: 'draft-1',
        service_operation_id: 'c1',
        quantity_milli: 1000,
        created_at: '07',
      },
      {
        original_line_id: 'draft-2',
        operation_line_id: 'draft-1',
        service_operation_id: 'c3',
        quantity_milli: 2000,
        created_at: '08',
      },
    ]);
    const journal = new SqliteOperationJournal({ createId: () => 'new' });
    expect(journal.isLaunchReferenced(sqlite, 'c2')).toBe(true);
    expect(journal.isLaunchReferenced(sqlite, 'c3')).toBe(true);
  });
  it('merged storage draft lines retain each original quantity and explicit null provenance', async () => {
    const sqlite = legacy();
    draft(sqlite);
    sqlite.exec("UPDATE operation_lines SET service_operation_id=NULL WHERE operation_id='draft'");
    expect((await execute(sqlite)).ok).toBe(true);
    expect(
      sqlite
        .prepare(
          'SELECT original_line_id,service_operation_id,quantity_milli FROM operation_line_service_origins ORDER BY original_line_id',
        )
        .all(),
    ).toEqual([
      { original_line_id: 'draft-1', service_operation_id: null, quantity_milli: 1000 },
      { original_line_id: 'draft-2', service_operation_id: null, quantity_milli: 2000 },
    ]);
  });
  it('legacy posted duplicate dates replay without rewriting posted rows', async () => {
    const sqlite = legacy();
    sqlite.exec(
      `UPDATE operation_lines SET quantity_milli=20000 WHERE id='t1-l'; INSERT INTO operation_lines(id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at) VALUES ('t1-l2','t1','i','c3',20000,'05');`,
    );
    expect((await execute(sqlite)).ok).toBe(true);
    expect(
      sqlite
        .prepare(
          `SELECT id,quantity_milli,service_operation_id FROM operation_lines WHERE operation_id='t1' ORDER BY id`,
        )
        .all(),
    ).toEqual([
      { id: 't1-l', quantity_milli: 20000, service_operation_id: 'c2' },
      { id: 't1-l2', quantity_milli: 20000, service_operation_id: 'c3' },
    ]);
  });
  it.each([
    ['noncalendar', `UPDATE operations SET operation_date='2026-02-30' WHERE id='c2'`],
    ['draft launch', `UPDATE operations SET state='DRAFT',posted_at=NULL WHERE id='c2'`],
    ['wrong primitive', `UPDATE operations SET operation_type_id='t' WHERE id='c2'`],
    [
      'missing reference',
      `UPDATE operation_lines SET service_operation_id='missing' WHERE id='t1-l'`,
    ],
  ])('invalid launch reference/date refuses conversion: %s', async (_, change) => {
    const sqlite = legacy();
    sqlite.pragma('foreign_keys=OFF');
    sqlite.exec(change);
    sqlite.pragma('foreign_keys=ON');
    const before = sqlite.serialize();
    expect(await execute(sqlite)).toMatchObject({
      ok: false,
      error: { code: 'TRANSITION_SOURCE_INVALID' },
    });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it('draft overflow rolls back every schema and journal change', async () => {
    const sqlite = legacy();
    draft(sqlite);
    sqlite
      .prepare(`UPDATE operation_lines SET quantity_milli=? WHERE id='draft-1'`)
      .run(Number.MAX_SAFE_INTEGER);
    const before = sqlite.serialize();
    expect(await execute(sqlite)).toMatchObject({
      ok: false,
      error: { code: 'TRANSITION_QUANTITY_OVERFLOW' },
    });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it('verification refuses missing merged provenance and rolls back the complete transition', async () => {
    const sqlite = legacy();
    draft(sqlite);
    const before = sqlite.serialize();
    class DamagedOrigins extends SqliteServiceDateTransitionRepository {
      public override convert(transaction: BetterSqlite3.Database) {
        const converted = super.convert(transaction);
        if (converted.ok)
          transaction.exec(
            "DELETE FROM operation_line_service_origins WHERE original_line_id='draft-2'",
          );
        return converted;
      }
    }
    expect(
      await new TransitionServiceDateShares(
        new SqliteTransactionRunner(sqlite),
        new DamagedOrigins(),
      ).execute(),
    ).toMatchObject({ ok: false, error: { code: 'TRANSITION_VERIFICATION_FAILED' } });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it('holder total mismatch rolls back conversion', async () => {
    const sqlite = legacy();
    sqlite.exec(`UPDATE balances SET quantity_milli=1 WHERE location_id='b'`);
    const before = sqlite.serialize();
    expect(await execute(sqlite)).toMatchObject({
      ok: false,
      error: { code: 'TRANSITION_VERIFICATION_FAILED' },
    });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it('current schema returns ALREADY_CURRENT without writes', async () => {
    const sqlite = database();
    createSchema5Database(sqlite);
    const before = sqlite.serialize();
    expect(await execute(sqlite)).toEqual({
      ok: true,
      value: { status: 'ALREADY_CURRENT', operationCount: 0, balanceCount: 0 },
    });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it.each(['LEGACY', 'CURRENT'] as const)(
    'refuses a %s source missing a required unrelated table without publishing output',
    async (version) => {
      const directory = folder();
      const source = join(directory, 'missing-table.sqlite');
      const output = join(directory, 'refused.pabak');
      const sqlite = version === 'LEGACY' ? legacy(source) : database(source);
      if (version === 'CURRENT') createSchema5Database(sqlite);
      sqlite.exec('DROP TABLE document_template_field_cases');
      const candidateBefore = sqlite.serialize();
      expect(await execute(sqlite)).toMatchObject({
        ok: false,
        error: { code: 'TRANSITION_SCHEMA_UNSUPPORTED' },
      });
      expect(sqlite.serialize().equals(candidateBefore)).toBe(true);
      sqlite.close();
      const sourceBefore = readFileSync(source);
      expect(
        await transitionServiceDateSource({ sourcePath: source, outputPath: output }),
      ).toMatchObject({ ok: false, error: { code: 'TRANSITION_SCHEMA_UNSUPPORTED' } });
      expect(readFileSync(source).equals(sourceBefore)).toBe(true);
      expect(() => readFileSync(output)).toThrow();
    },
  );
  it('verification rejects unrelated schema damage after conversion and rolls back the candidate', async () => {
    const sqlite = legacy();
    const before = sqlite.serialize();
    class MissingRequiredTable extends SqliteServiceDateTransitionRepository {
      public override convert(transaction: BetterSqlite3.Database) {
        const converted = super.convert(transaction);
        if (converted.ok) transaction.exec('DROP TABLE document_template_field_cases');
        return converted;
      }
    }
    expect(
      await new TransitionServiceDateShares(
        new SqliteTransactionRunner(sqlite),
        new MissingRequiredTable(),
      ).execute(),
    ).toMatchObject({ ok: false, error: { code: 'TRANSITION_VERIFICATION_FAILED' } });
    expect(sqlite.serialize().equals(before)).toBe(true);
  });
  it('unsupported schema is refused', async () => {
    const sqlite = legacy();
    sqlite.exec(`UPDATE app_metadata SET value='3'`);
    expect(await execute(sqlite)).toMatchObject({
      ok: false,
      error: { code: 'TRANSITION_SCHEMA_UNSUPPORTED' },
    });
  });
  it('snapshot includes uncheckpointed WAL and seals a new accepted backup while old backups are refused', async () => {
    const directory = folder();
    const source = join(directory, 'source.sqlite');
    const output = join(directory, 'new.pabak');
    const sqlite = legacy(source);
    sqlite.pragma('journal_mode=WAL');
    sqlite.pragma('wal_autocheckpoint=0');
    sqlite.exec(`UPDATE operations SET note='WAL note' WHERE id='t2'`);
    const before = readFileSync(source);
    const wal = readFileSync(`${source}-wal`);
    expect(
      await transitionServiceDateSource({ sourcePath: source, outputPath: output }),
    ).toMatchObject({ ok: true });
    expect(readFileSync(source).equals(before)).toBe(true);
    expect(readFileSync(`${source}-wal`).equals(wal)).toBe(true);
    const sealed = decodeBackupContainer(readFileSync(output), {
      supportsSchemaStamp: (stamp) => stamp === 5,
    });
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) throw new Error('Missing sealed backup');
    const bodyPath = join(directory, 'verified.sqlite');
    writeFileSync(bodyPath, sealed.value.body);
    expect(database(bodyPath).prepare(`SELECT note FROM operations WHERE id='t2'`).get()).toEqual({
      note: 'WAL note',
    });
    expect(
      decodeBackupContainer(
        encodeBackupContainer({ body: sqlite.serialize(), createdAt: 'now', schemaStamp: 4 }),
        { supportsSchemaStamp: (stamp) => stamp === 5 },
      ),
    ).toMatchObject({ ok: false, error: { reason: 'SCHEMA_MISMATCH' } });
  });
  it('failed conversion does not touch source or publish output', async () => {
    const directory = folder();
    const source = join(directory, 'source.sqlite');
    const output = join(directory, 'new.pabak');
    const sqlite = legacy(source);
    sqlite.exec(`UPDATE operations SET operation_date='2026-02-30' WHERE id='c2'`);
    sqlite.close();
    const before = readFileSync(source);
    expect(
      await transitionServiceDateSource({ sourcePath: source, outputPath: output }),
    ).toMatchObject({ ok: false, error: { code: 'TRANSITION_SOURCE_INVALID' } });
    expect(readFileSync(source).equals(before)).toBe(true);
    expect(() => readFileSync(output)).toThrow();
  });
  it('never overwrites an existing output', async () => {
    const directory = folder();
    const source = join(directory, 'source.sqlite');
    const output = join(directory, 'new.pabak');
    legacy(source);
    writeFileSync(output, 'keep');
    expect(
      await transitionServiceDateSource({ sourcePath: source, outputPath: output }),
    ).toMatchObject({ ok: false, error: { code: 'TRANSITION_STORAGE_FAILURE' } });
    expect(readFileSync(output, 'utf8')).toBe('keep');
  });
});

it('converts safe posted duplicate sums above the editable line maximum', async () => {
  const sqlite = legacy();
  sqlite.exec(`DELETE FROM operation_lines; DELETE FROM balances;
    INSERT INTO operation_lines(id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at) VALUES
    ('in-1','in','i',NULL,600000000000,'01'),('in-2','in','i',NULL,600000000000,'01'),('in-3','in','i',NULL,1,'01'),
    ('c1-l','c1','i',NULL,600000000000,'02'),('c2-l','c2','i',NULL,600000000000,'03'),
    ('c3-l','c3','i',NULL,1,'04'),
    ('t1-1','t1','i','c1',600000000000,'05'),('t1-2','t1','i','c2',600000000000,'05'),
    ('t2-1','t2','i','c1',600000000000,'06'),('t2-2','t2','i','c2',600000000000,'06');
    INSERT INTO balances(inventory_item_id,location_id,responsible_person_id,service_operation_id,quantity_milli,updated_at) VALUES
    ('i','a','p','c1',600000000000,'06'),('i','a','p','c2',600000000000,'06'),('i','a','p','c3',1,'06');`);
  const original = rows(sqlite, 'operation_lines');
  expect(await execute(sqlite)).toMatchObject({ ok: true });
  expect(
    sqlite.prepare('SELECT quantity_milli FROM balances WHERE quantity_milli>0').all(),
  ).toEqual([{ quantity_milli: 1_200_000_000_001 }]);
  expect(
    rows(sqlite, 'operation_lines').map((row) => {
      const { served_since: ignored, ...line } = row as Record<string, unknown>;
      void ignored;
      return line;
    }),
  ).toEqual(original);
});

it('refuses above-limit editable draft sums with rollback and no sealed output', async () => {
  const directory = folder();
  const source = join(directory, 'source.sqlite');
  const output = join(directory, 'refused.pabak');
  const sqlite = legacy(source);
  draft(sqlite);
  sqlite.exec("UPDATE operation_lines SET quantity_milli=600000000000 WHERE operation_id='draft'");
  const candidateBefore = sqlite.serialize();
  expect(await execute(sqlite)).toMatchObject({
    ok: false,
    error: { code: 'TRANSITION_QUANTITY_OVERFLOW' },
  });
  expect(sqlite.serialize().equals(candidateBefore)).toBe(true);
  sqlite.close();
  const sourceBefore = readFileSync(source);
  expect(
    await transitionServiceDateSource({ sourcePath: source, outputPath: output }),
  ).toMatchObject({ ok: false, error: { code: 'TRANSITION_QUANTITY_OVERFLOW' } });
  expect(readFileSync(source).equals(sourceBefore)).toBe(true);
  expect(() => readFileSync(output)).toThrow();
});
