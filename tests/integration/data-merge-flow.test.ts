import type BetterSqlite3 from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rebuildBalancesWithin } from '../../src/application/operations/rebuild-balances';
import type { Handle } from '../../src/main/ipc/handle';
import { createDataMergeModule, registerDataMergeIpc } from '../../src/main/modules/data-merge';
import { SqliteBalanceProjection } from '../../src/infrastructure/database/operations/sqlite-balance-projection';
import { SqliteOperationJournal } from '../../src/infrastructure/database/operations/sqlite-operation-journal';
import { SqliteTransactionRunner } from '../../src/infrastructure/database/sqlite-transaction-runner';
import { mergeRegistry } from '../../src/infrastructure/database/data-merge/merge-registry';
import {
  dataMergeChannels,
  type MergeAnalysisDto,
  type MergeDecisionDto,
  type MergePickOutcomeDto,
  type MergeReceiptDto,
} from '../../src/shared/data-merge/contract';
import type { Result } from '../../src/shared/ipc/result';
import { createBackupCopyFixture } from '../support/backup-copy-fixture';

const fixture = createBackupCopyFixture();

afterEach(() => fixture.dispose());

const BASE_IN_POSTED_AT = '2026-01-02T00:00:00.000Z';

function seedBase(sqlite: BetterSqlite3.Database): void {
  sqlite.exec(`
    INSERT INTO locations (id, name) VALUES ('L1', 'Склад'), ('L2', 'Кабінет');
    INSERT INTO operation_types (id, name, primitive)
      VALUES ('incoming', 'Надходження', 'INCOMING'), ('outgoing', 'Списання', 'OUTGOING');
  `);
  addItem(sqlite, 'I0', 'N-0');
  post(sqlite, {
    id: 'base-in',
    type: 'incoming',
    item: 'I0',
    quantity: 10_000,
    location: 'L1',
    at: BASE_IN_POSTED_AT,
  });
}

function addItem(sqlite: BetterSqlite3.Database, id: string, nomenclature: string): void {
  sqlite
    .prepare(
      `INSERT INTO inventory_items (id, nomenclature_number, name, unit, unit_price_minor)
       VALUES (?, ?, ?, 'шт', 100)`,
    )
    .run(id, nomenclature, `Майно ${id}`);
}

function post(
  sqlite: BetterSqlite3.Database,
  input: {
    id: string;
    type: 'incoming' | 'outgoing';
    item: string;
    quantity: number;
    location: string;
    at: string;
  },
): void {
  const incoming = input.type === 'incoming';
  sqlite
    .prepare(
      `INSERT INTO operations (id, operation_type_id, state, operation_date, source_location_id,
         destination_location_id, posted_at, created_at, updated_at)
       VALUES (?, ?, 'POSTED', '2026-01-02', ?, ?, ?, ?, ?)`,
    )
    .run(
      input.id,
      input.type,
      incoming ? null : input.location,
      incoming ? input.location : null,
      input.at,
      input.at,
      input.at,
    );
  sqlite
    .prepare(
      `INSERT INTO operation_lines (id, operation_id, inventory_item_id, quantity_milli)
       VALUES (?, ?, ?, ?)`,
    )
    .run(`${input.id}-line`, input.id, input.item, input.quantity);
}

function snapshot(sqlite: BetterSqlite3.Database): string {
  const tables = [
    ...mergeRegistry.aggregates.flatMap((aggregate) => [
      aggregate.root,
      ...aggregate.children.map((link) => link.table),
    ]),
    'balances',
  ];
  return JSON.stringify(
    tables.map((table) => [
      table,
      (
        sqlite.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all() as Record<string, unknown>[]
      ).map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            value instanceof Uint8Array ? Array.from(value) : value,
          ]),
        ),
      ),
    ]),
  );
}

type Handler = (request: unknown) => Promise<unknown>;

/** The real module over a working database; the dialog answers with the chosen copy paths. */
function mergeSession(workingBase: string, copyPaths: readonly string[]) {
  const working = fixture.branch(workingBase);
  const chooseMergeSources = vi.fn(async () => copyPaths);
  const system = {
    createId: () => 'id',
    now: () => '2026-11-20T10:00:00.000Z',
    today: () => '2026-11-20',
  };
  const module = createDataMergeModule({
    sqlite: working.sqlite,
    transactions: new SqliteTransactionRunner(working.sqlite),
    system,
    dialogs: { chooseMergeSources },
    workingDatabase: { temporaryDirectory: fixture.folder('temp') },
  } as never);
  const handlers = new Map<string, Handler>();
  registerDataMergeIpc(
    ((channel: { name: string }, handler: Handler) => {
      handlers.set(channel.name, handler);
    }) as unknown as Handle,
    module,
  );

  return {
    sqlite: working.sqlite,
    pick: () =>
      handlers.get(dataMergeChannels.pickSources.name)!(undefined) as Promise<
        Result<MergePickOutcomeDto>
      >,
    apply: (request: unknown) =>
      handlers.get(dataMergeChannels.apply.name)!(
        dataMergeChannels.apply.request.parse(request),
      ) as Promise<Result<{ status: 'MERGED'; receipt: MergeReceiptDto }>>,
    rebuild: () =>
      working.sqlite.transaction(() =>
        rebuildBalancesWithin({
          transaction: working.sqlite,
          journal: new SqliteOperationJournal(system),
          balances: new SqliteBalanceProjection(),
          at: system.now(),
        }),
      )(),
  };
}

async function analyse(session: ReturnType<typeof mergeSession>) {
  const picked = await session.pick();
  if (!picked.ok || picked.value.status !== 'ANALYSED') {
    throw new Error('The analysis was expected to succeed');
  }
  return picked.value.analysis;
}

function requestFor(analysis: MergeAnalysisDto, decisions: MergeDecisionDto[] = []) {
  return {
    sources: analysis.sources.map((source) => ({ path: source.path, checksum: source.checksum })),
    decisions,
  };
}

function balancesOf(sqlite: BetterSqlite3.Database): Record<string, number> {
  const rows = sqlite
    .prepare(
      'SELECT inventory_item_id AS item, location_id AS location, quantity_milli AS quantity FROM balances',
    )
    .all() as { item: string; location: string; quantity: number }[];
  return Object.fromEntries(rows.map((row) => [`${row.item}@${row.location}`, row.quantity]));
}

describe('backup merge, end to end', () => {
  it('three copies with disjoint inventory merge into the union and balances equal a full rebuild', async () => {
    const base = fixture.buildBase(seedBase);
    const copies = [
      fixture.writeCopy(base, 'a.pabak', (sqlite) => {
        addItem(sqlite, 'A1', 'N-A');
        post(sqlite, {
          id: 'a-in',
          type: 'incoming',
          item: 'A1',
          quantity: 3_000,
          location: 'L1',
          at: '2026-02-01T00:00:00.000Z',
        });
      }),
      fixture.writeCopy(base, 'b.pabak', (sqlite) => {
        addItem(sqlite, 'B1', 'N-B');
        post(sqlite, {
          id: 'b-in',
          type: 'incoming',
          item: 'B1',
          quantity: 4_000,
          location: 'L2',
          at: '2026-02-02T00:00:00.000Z',
        });
      }),
      fixture.writeCopy(base, 'c.pabak', (sqlite) => {
        addItem(sqlite, 'C1', 'N-C');
        post(sqlite, {
          id: 'c-in',
          type: 'incoming',
          item: 'C1',
          quantity: 5_000,
          location: 'L1',
          at: '2026-02-03T00:00:00.000Z',
        });
      }),
    ];
    const session = mergeSession(base, copies);
    const analysis = await analyse(session);
    expect(analysis.conflicts).toEqual([]);
    expect(analysis.nothingNew).toBe(false);

    const merged = await session.apply(requestFor(analysis));

    expect(merged).toMatchObject({
      ok: true,
      value: { status: 'MERGED', receipt: { added: 6, replaced: 0 } },
    });
    expect(
      session.sqlite
        .prepare('SELECT id FROM inventory_items ORDER BY id')
        .pluck()
        .all() as string[],
    ).toEqual(['A1', 'B1', 'C1', 'I0']);
    expect(balancesOf(session.sqlite)).toEqual({
      'I0@L1': 10_000,
      'A1@L1': 3_000,
      'B1@L2': 4_000,
      'C1@L1': 5_000,
    });
    const rebuilt = session.rebuild();
    expect(rebuilt).toMatchObject({ ok: true, value: { wasConsistent: true, operationCount: 4 } });
  });

  it('changed shared location needs an explicit VERSION decision', async () => {
    const base = fixture.buildBase(seedBase);
    const copy = fixture.writeCopy(base, 'a.pabak', (sqlite) => {
      sqlite.exec(
        "UPDATE locations SET name = 'Склад (новий)', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = 'L1'",
      );
    });
    const session = mergeSession(base, [copy]);
    const analysis = await analyse(session);
    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({
      kind: 'VERSIONS',
      ref: { root: 'locations', id: 'L1' },
      suggestedSourceId: copy,
    });
    const before = snapshot(session.sqlite);

    const withoutDecision = await session.apply(requestFor(analysis));
    expect(withoutDecision).toMatchObject({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INCOMPLETE' },
    });
    expect(snapshot(session.sqlite)).toBe(before);

    const merged = await session.apply(
      requestFor(analysis, [{ kind: 'VERSION', conflictId: conflict.id, sourceId: copy }]),
    );
    expect(merged).toMatchObject({ ok: true, value: { receipt: { replaced: 1 } } });
    expect(session.sqlite.prepare("SELECT name FROM locations WHERE id = 'L1'").pluck().get()).toBe(
      'Склад (новий)',
    );
  });

  it('same nomenclature number with different ids resolved SAME_RECORD leaves no dangling reference', async () => {
    const base = fixture.buildBase(seedBase);
    const session = mergeSession(base, [
      fixture.writeCopy(base, 'a.pabak', (sqlite) => {
        addItem(sqlite, 'C1', '1042');
        post(sqlite, {
          id: 'c-in',
          type: 'incoming',
          item: 'C1',
          quantity: 3_000,
          location: 'L1',
          at: '2026-02-01T00:00:00.000Z',
        });
      }),
    ]);
    addItem(session.sqlite, 'W1', '1042');
    post(session.sqlite, {
      id: 'w-in',
      type: 'incoming',
      item: 'W1',
      quantity: 5_000,
      location: 'L1',
      at: '2026-02-02T00:00:00.000Z',
    });
    const analysis = await analyse(session);
    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({ kind: 'UNIQUE_KEY', keyName: 'nomenclature_number' });

    const merged = await session.apply(
      requestFor(analysis, [
        {
          kind: 'SAME_RECORD',
          conflictId: conflict.id,
          winner: { root: 'inventory_items', id: 'W1' },
        },
      ]),
    );

    expect(merged).toMatchObject({ ok: true, value: { receipt: { aliased: 1 } } });
    expect(
      session.sqlite.prepare("SELECT 1 FROM inventory_items WHERE id = 'C1'").get(),
    ).toBeUndefined();
    expect(
      session.sqlite
        .prepare("SELECT inventory_item_id FROM operation_lines WHERE operation_id = 'c-in'")
        .pluck()
        .get(),
    ).toBe('W1');
    expect(session.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(balancesOf(session.sqlite)['W1@L1']).toBe(8_000);
  });

  it('a merge producing a negative balance returns MERGE_RESULT_INVALID and every table equals its snapshot before the call', async () => {
    const base = fixture.buildBase(seedBase);
    const copies = ['x', 'y'].map((name, position) =>
      fixture.writeCopy(base, `${name}.pabak`, (sqlite) => {
        post(sqlite, {
          id: `${name}-out`,
          type: 'outgoing',
          item: 'I0',
          quantity: 8_000,
          location: 'L1',
          at: `2026-03-0${position + 1}T00:00:00.000Z`,
        });
      }),
    );
    const session = mergeSession(base, copies);
    const analysis = await analyse(session);
    expect(analysis.conflicts).toEqual([]);
    const before = snapshot(session.sqlite);

    const merged = await session.apply(requestFor(analysis));

    expect(merged).toMatchObject({ ok: false, error: { code: 'MERGE_RESULT_INVALID' } });
    expect(snapshot(session.sqlite)).toBe(before);
  });

  it('a copy identical to the working database changes nothing and reports nothingNew', async () => {
    const base = fixture.buildBase(seedBase);
    const session = mergeSession(base, [fixture.writeCopy(base, 'same.pabak')]);
    const analysis = await analyse(session);
    expect(analysis.nothingNew).toBe(true);
    expect(analysis.sources[0]).toMatchObject({ fresh: 0, conflicting: 0 });
    const before = snapshot(session.sqlite);
    const changesBefore = session.sqlite.prepare('SELECT total_changes()').pluck().get();

    const merged = await session.apply(requestFor(analysis));

    expect(merged).toMatchObject({
      ok: true,
      value: { receipt: { added: 0, replaced: 0, aliased: 0, balances: null } },
    });
    expect(snapshot(session.sqlite)).toBe(before);
    expect(session.sqlite.prepare('SELECT total_changes()').pluck().get()).toBe(changesBefore);
  });

  it('a template with a different BLOB is a VERSIONS conflict whose DTO carries no bytes', async () => {
    const base = fixture.buildBase(seedBase);
    const copy = fixture.writeCopy(base, 'a.pabak', (sqlite) => {
      sqlite
        .prepare(
          `UPDATE document_templates SET source_bytes = ?, updated_at = '2030-01-01T00:00:00.000Z'
           WHERE id = 'built-in-example-template-v1'`,
        )
        .run(Buffer.from([9, 9, 9, 9, 9]));
    });
    const session = mergeSession(base, [copy]);

    const analysis = await analyse(session);

    const [conflict] = analysis.conflicts;
    expect(conflict).toMatchObject({
      kind: 'VERSIONS',
      ref: { root: 'document_templates', id: 'built-in-example-template-v1' },
      differingColumns: expect.arrayContaining(['source_bytes']),
    });
    const text = JSON.stringify(analysis);
    expect(text).toContain('файл, 5 байт');
    expect(text).not.toContain('[9,9,9,9,9]');
  });

  it('second identical run adds nothing', async () => {
    const base = fixture.buildBase(seedBase);
    const copy = fixture.writeCopy(base, 'a.pabak', (sqlite) => {
      addItem(sqlite, 'A1', 'N-A');
      post(sqlite, {
        id: 'a-in',
        type: 'incoming',
        item: 'A1',
        quantity: 3_000,
        location: 'L1',
        at: '2026-02-01T00:00:00.000Z',
      });
    });
    const session = mergeSession(base, [copy]);
    const first = await analyse(session);
    await session.apply(requestFor(first));

    const second = await analyse(session);

    expect(second.nothingNew).toBe(true);
    const again = await session.apply(requestFor(second));
    expect(again).toMatchObject({
      ok: true,
      value: { receipt: { added: 0, replaced: 0, balances: null } },
    });
  });

  it('a copy replaced after the analysis is refused with MERGE_SOURCE_CHANGED', async () => {
    const base = fixture.buildBase(seedBase);
    const first = fixture.writeCopy(base, 'a.pabak');
    const session = mergeSession(base, [first]);
    const analysis = await analyse(session);
    const staleRequest = {
      sources: [{ path: first, checksum: 'f'.repeat(64) }],
      decisions: [],
    };
    expect(analysis.sources[0].checksum).not.toBe('f'.repeat(64));
    const before = snapshot(session.sqlite);

    const result = await session.apply(staleRequest);

    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_SOURCE_CHANGED' } });
    expect(snapshot(session.sqlite)).toBe(before);
  });
});
