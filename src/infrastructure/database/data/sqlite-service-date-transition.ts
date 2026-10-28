import BetterSqlite3 from 'better-sqlite3';
import { err, ok, type Result } from '../../../domain/result';
import { maximumQuantityMilli } from '../../../domain/quantity';
import { isValidCalendarDate } from '../../../domain/calendar-date';
import type {
  ServiceDateTransitionError,
  ServiceDateTransitionReceipt,
  ServiceDateTransitionRepository,
} from '../../../application/data/ports';
import { replayPostedOperations } from '../../../domain/operations/balance-stages';
import { serviceDateAccountingSchema } from '../create-schema';
import { schema5Baseline } from '../schema-5-baseline';
import { SqliteOperationJournal } from '../operations/sqlite-operation-journal';
import { SqliteBalanceProjection } from '../operations/sqlite-balance-projection';

type LegacyLine = {
  id: string;
  operation_id: string;
  inventory_item_id: string;
  service_operation_id: string | null;
  quantity_milli: number;
  created_at: string;
  served_since: string | null;
  state: 'POSTED' | 'DRAFT';
};
type HolderQuantity = {
  inventory_item_id: string;
  location_id: string;
  responsible_person_id: string | null;
  quantity_milli: number;
};
const messages: Record<ServiceDateTransitionError['code'], string> = {
  TRANSITION_SCHEMA_UNSUPPORTED: 'Схема резервної копії не підтримує цей перехід',
  TRANSITION_SOURCE_INVALID: 'Резервна копія містить некоректні дати або історичні посилання',
  TRANSITION_QUANTITY_OVERFLOW:
    'Сума кількості перевищує допустимий діапазон залишку або рядка чернетки',
  TRANSITION_VERIFICATION_FAILED: 'Перетворена копія не пройшла перевірку цілісності та залишків',
  TRANSITION_STORAGE_FAILURE: 'Не вдалося виконати перехід резервної копії',
};
function failure(code: ServiceDateTransitionError['code']) {
  return err({ code, message: messages[code] });
}
function holderTotals(rows: readonly HolderQuantity[]): string | null {
  const totals = new Map<string, bigint>();
  for (const row of rows) {
    if (!Number.isSafeInteger(row.quantity_milli) || row.quantity_milli < 0) return null;
    const key = JSON.stringify([row.inventory_item_id, row.location_id, row.responsible_person_id]);
    totals.set(key, (totals.get(key) ?? 0n) + BigInt(row.quantity_milli));
  }
  return JSON.stringify(
    [...totals]
      .filter(([, quantity]) => quantity !== 0n)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, quantity]) => [key, String(quantity)]),
  );
}
function canonicalSql(sql: string) {
  return sql
    .replace(/--[^\n]*/gu, '')
    .replace(/IF NOT EXISTS/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/;$/u, '');
}
type SchemaObject = { type: string; name: string; tbl_name: string; sql: string };
function schemaObjects(sqlite: BetterSqlite3.Database): SchemaObject[] {
  return sqlite
    .prepare(
      "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name",
    )
    .all() as SchemaObject[];
}
function schemaMatches(sqlite: BetterSqlite3.Database, version: 'LEGACY' | 'CURRENT') {
  const canonical = new BetterSqlite3(':memory:');
  try {
    // Only the independent scratch connection receives DDL; the candidate is read without changes.
    canonical.exec(`
      CREATE TABLE IF NOT EXISTS app_metadata (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
    canonical.exec(schema5Baseline);
    const expected = schemaObjects(canonical)
      .filter(
        (object) => version === 'CURRENT' || object.tbl_name !== 'operation_line_service_origins',
      )
      .map((object) => {
        let sql = canonicalSql(object.sql);
        if (version === 'LEGACY') {
          if (object.name === 'operation_lines') sql = sql.replace('served_since TEXT, ', '');
          if (object.name === 'balances')
            sql = sql.replace(
              'served_since TEXT,',
              'service_operation_id TEXT REFERENCES operations(id),',
            );
          if (object.name === 'balance_share_unique')
            sql = sql.replace('served_since', 'service_operation_id');
        }
        return { ...object, sql };
      });
    const actual = schemaObjects(sqlite).map((object) => ({
      ...object,
      sql: canonicalSql(object.sql),
    }));
    return JSON.stringify(actual) === JSON.stringify(expected);
  } finally {
    canonical.close();
  }
}
/** Converts only an isolated schema-4 candidate using canonical DDL and the normal pure journal replay.
 * The application owns the transaction. Temporary snapshots preserve holder totals and journal identities.
 */
export class SqliteServiceDateTransitionRepository implements ServiceDateTransitionRepository<BetterSqlite3.Database> {
  public inspect(
    sqlite: BetterSqlite3.Database,
  ): Result<'LEGACY' | 'CURRENT', ServiceDateTransitionError> {
    const metadata = sqlite
      .prepare(`SELECT 1 FROM sqlite_schema WHERE type='table' AND name='app_metadata'`)
      .get();
    if (!metadata) return failure('TRANSITION_SCHEMA_UNSUPPORTED');
    const stamp = sqlite
      .prepare(`SELECT value FROM app_metadata WHERE key='schema_stamp'`)
      .get() as { value: string } | undefined;
    if (stamp?.value !== '4' && stamp?.value !== '5')
      return failure('TRANSITION_SCHEMA_UNSUPPORTED');
    const version = stamp.value === '4' ? 'LEGACY' : 'CURRENT';
    if (!schemaMatches(sqlite, version)) return failure('TRANSITION_SCHEMA_UNSUPPORTED');
    if (
      sqlite.pragma('integrity_check', { simple: true }) !== 'ok' ||
      (sqlite.pragma('foreign_key_check') as unknown[]).length > 0
    )
      return failure('TRANSITION_SOURCE_INVALID');
    if (version === 'CURRENT') return ok('CURRENT');
    const dates = sqlite.prepare(`SELECT operation_date FROM operations`).all() as {
      operation_date: string;
    }[];
    if (dates.some(({ operation_date }) => !isValidCalendarDate(operation_date)))
      return failure('TRANSITION_SOURCE_INVALID');
    const invalid = sqlite
      .prepare(
        `SELECT 1 FROM (
      SELECT service_operation_id FROM operation_lines WHERE service_operation_id IS NOT NULL
      UNION SELECT service_operation_id FROM balances WHERE service_operation_id IS NOT NULL
    ) AS references_to_launch
    LEFT JOIN operations AS launch ON launch.id=references_to_launch.service_operation_id
    LEFT JOIN operation_types AS type ON type.id=launch.operation_type_id
    WHERE launch.id IS NULL OR launch.state<>'POSTED' OR type.primitive<>'COMMISSION' LIMIT 1`,
      )
      .get();
    if (invalid) return failure('TRANSITION_SOURCE_INVALID');
    return ok('LEGACY');
  }
  public convert(sqlite: BetterSqlite3.Database): Result<void, ServiceDateTransitionError> {
    sqlite.exec(`CREATE TEMP TABLE transition_holder_quantities AS SELECT inventory_item_id,location_id,responsible_person_id,quantity_milli FROM balances;
      CREATE TEMP TABLE transition_headers AS SELECT * FROM operations;
      CREATE TEMP TABLE transition_posted_lines AS SELECT lines.* FROM operation_lines AS lines JOIN operations ON operations.id=lines.operation_id WHERE operations.state='POSTED';
      CREATE TEMP TABLE transition_lines AS SELECT lines.*, launch.operation_date AS served_since, operations.state FROM operation_lines AS lines JOIN operations ON operations.id=lines.operation_id LEFT JOIN operations AS launch ON launch.id=lines.service_operation_id;
      DROP TABLE balances;
      DROP TABLE operation_lines;`);
    sqlite.exec(serviceDateAccountingSchema);
    const lines = sqlite
      .prepare('SELECT * FROM temp.transition_lines ORDER BY created_at,id')
      .all() as LegacyLine[];
    const draftGroups = new Map<string, LegacyLine[]>();
    for (const line of lines) {
      if (!Number.isSafeInteger(line.quantity_milli))
        return failure('TRANSITION_QUANTITY_OVERFLOW');
      if (line.quantity_milli <= 0) return failure('TRANSITION_SOURCE_INVALID');
      if (line.state === 'DRAFT') {
        const key = JSON.stringify([line.operation_id, line.inventory_item_id, line.served_since]);
        draftGroups.set(key, [...(draftGroups.get(key) ?? []), line]);
      }
    }
    const insert = sqlite.prepare(
      `INSERT INTO operation_lines(id,operation_id,inventory_item_id,service_operation_id,served_since,quantity_milli,created_at) VALUES (?,?,?,?,?,?,?)`,
    );
    const insertOrigin = sqlite.prepare(
      `INSERT INTO operation_line_service_origins(original_line_id,operation_line_id,service_operation_id,quantity_milli,created_at) VALUES (?,?,?,?,?)`,
    );
    const write = (line: LegacyLine, quantity: number) =>
      insert.run(
        line.id,
        line.operation_id,
        line.inventory_item_id,
        line.service_operation_id,
        line.served_since,
        quantity,
        line.created_at,
      );
    for (const line of lines.filter(({ state }) => state === 'POSTED'))
      write(line, line.quantity_milli);
    for (const group of draftGroups.values()) {
      let quantity = 0;
      for (const line of group) {
        if (line.quantity_milli > Number.MAX_SAFE_INTEGER - quantity)
          return failure('TRANSITION_QUANTITY_OVERFLOW');
        quantity += line.quantity_milli;
      }
      if (quantity > maximumQuantityMilli) return failure('TRANSITION_QUANTITY_OVERFLOW');
      const retained = group[0];
      write(retained, quantity);
      if (group.length > 1)
        for (const original of group) {
          insertOrigin.run(
            original.id,
            retained.id,
            original.service_operation_id,
            original.quantity_milli,
            original.created_at,
          );
        }
    }
    const replay = this.replay(sqlite);
    if (!replay.ok) return replay;
    new SqliteBalanceProjection().replaceFromRebuild(sqlite, {
      balances: replay.value,
      at: new Date().toISOString(),
    });
    sqlite.prepare(`UPDATE app_metadata SET value='5' WHERE key='schema_stamp'`).run();
    return ok(undefined);
  }
  public verify(
    sqlite: BetterSqlite3.Database,
  ): Result<ServiceDateTransitionReceipt, ServiceDateTransitionError> {
    if (
      sqlite.pragma('integrity_check', { simple: true }) !== 'ok' ||
      (sqlite.pragma('foreign_key_check') as unknown[]).length > 0 ||
      !schemaMatches(sqlite, 'CURRENT')
    )
      return failure('TRANSITION_VERIFICATION_FAILED');
    const replay = this.replay(sqlite);
    if (!replay.ok) return replay;
    if (!new SqliteBalanceProjection().matches(sqlite, replay.value))
      return failure('TRANSITION_VERIFICATION_FAILED');
    const transitioned = sqlite
      .prepare(`SELECT 1 FROM sqlite_temp_schema WHERE name='transition_holder_quantities'`)
      .get();
    if (transitioned) {
      const oldTotals = holderTotals(
        sqlite.prepare('SELECT * FROM temp.transition_holder_quantities').all() as HolderQuantity[],
      );
      const newTotals = holderTotals(
        sqlite
          .prepare(
            'SELECT inventory_item_id,location_id,responsible_person_id,quantity_milli FROM balances',
          )
          .all() as HolderQuantity[],
      );
      if (oldTotals === null || oldTotals !== newTotals)
        return failure('TRANSITION_VERIFICATION_FAILED');
      sqlite.exec(`CREATE TEMP TABLE transition_expected_origins AS
        SELECT original.id AS original_line_id, retained.id AS operation_line_id,
          original.service_operation_id, original.quantity_milli, original.created_at
        FROM temp.transition_lines AS original
        JOIN operation_lines AS retained ON retained.operation_id=original.operation_id
          AND retained.inventory_item_id=original.inventory_item_id
          AND retained.served_since IS original.served_since
        WHERE original.state='DRAFT' AND (
          SELECT COUNT(*) FROM temp.transition_lines AS sibling
          WHERE sibling.operation_id=original.operation_id
            AND sibling.inventory_item_id=original.inventory_item_id
            AND sibling.served_since IS original.served_since
        ) > 1`);
      const originsMissing = sqlite
        .prepare(
          `SELECT * FROM temp.transition_expected_origins EXCEPT SELECT * FROM operation_line_service_origins`,
        )
        .get();
      const originsAdded = sqlite
        .prepare(
          `SELECT * FROM operation_line_service_origins EXCEPT SELECT * FROM temp.transition_expected_origins`,
        )
        .get();
      if (originsMissing || originsAdded) return failure('TRANSITION_VERIFICATION_FAILED');
      sqlite.exec('DROP TABLE temp.transition_expected_origins');
      const headersChanged = sqlite
        .prepare(`SELECT * FROM operations EXCEPT SELECT * FROM temp.transition_headers`)
        .get();
      const headersLost = sqlite
        .prepare(`SELECT * FROM temp.transition_headers EXCEPT SELECT * FROM operations`)
        .get();
      const linesChanged = sqlite
        .prepare(
          `SELECT id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at FROM operation_lines WHERE operation_id IN (SELECT id FROM operations WHERE state='POSTED') EXCEPT SELECT * FROM temp.transition_posted_lines`,
        )
        .get();
      const linesLost = sqlite
        .prepare(
          `SELECT * FROM temp.transition_posted_lines EXCEPT SELECT id,operation_id,inventory_item_id,service_operation_id,quantity_milli,created_at FROM operation_lines`,
        )
        .get();
      if (headersChanged || headersLost || linesChanged || linesLost)
        return failure('TRANSITION_VERIFICATION_FAILED');
      sqlite.exec(
        'DROP TABLE temp.transition_holder_quantities; DROP TABLE temp.transition_headers; DROP TABLE temp.transition_posted_lines; DROP TABLE temp.transition_lines;',
      );
    }
    const counts = sqlite
      .prepare(
        `SELECT (SELECT COUNT(*) FROM operations) AS operationCount,(SELECT COUNT(*) FROM balances) AS balanceCount`,
      )
      .get() as { operationCount: number; balanceCount: number };
    return ok({ status: transitioned ? 'CONVERTED' : 'ALREADY_CURRENT', ...counts });
  }
  private replay(sqlite: BetterSqlite3.Database) {
    const replayed = replayPostedOperations(
      new SqliteOperationJournal({
        createId: () => {
          throw new Error('Transition never creates journal identifiers');
        },
      }).readPostedMovementsChronologically(sqlite),
    );
    if (!replayed.ok)
      return failure(
        replayed.error.code === 'BALANCE_QUANTITY_OUT_OF_RANGE'
          ? 'TRANSITION_QUANTITY_OVERFLOW'
          : 'TRANSITION_SOURCE_INVALID',
      );
    return replayed;
  }
}
