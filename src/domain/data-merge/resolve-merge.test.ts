import { describe, expect, it } from 'vitest';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type MergeRow,
  type MergeSource,
} from './merge-model';
import { planMerge } from './plan-merge';
import { resolveMerge, type MergeDecision } from './resolve-merge';

const locations: AggregateDescriptor = {
  root: 'locations',
  children: [],
  uniqueKeys: [],
  references: [],
};

const inventoryItems: AggregateDescriptor = {
  root: 'inventory_items',
  children: [],
  uniqueKeys: [{ name: 'nomenclature_number', columns: ['nomenclature_number'] }],
  references: [],
};

function source(id: string, tables: Record<string, readonly MergeRow[]>): MergeSource {
  return { id, tables };
}

function location(id: string, name = id, updatedAt = '2026-01-01'): MergeRow {
  return { id, name, updated_at: updatedAt };
}

function item(id: string, nomenclature: string, name = id): MergeRow {
  return { id, nomenclature_number: nomenclature, name, updated_at: '2026-01-01' };
}

function resolve(
  descriptors: readonly AggregateDescriptor[],
  sources: readonly MergeSource[],
  decisions: readonly MergeDecision[],
) {
  const plan = planMerge({ descriptors, sources });
  return resolveMerge({ descriptors, sources, plan, decisions });
}

describe('resolveMerge — versions', () => {
  const sources = [
    source(WORKING_SOURCE, { locations: [location('L1', 'Склад', '2026-01-01')] }),
    source('a.pabak', { locations: [location('L1', 'Склад №2', '2026-02-01')] }),
  ];

  it('missing decision for a VERSIONS conflict is INCOMPLETE listing its id', () => {
    const result = resolve([locations], sources, []);
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INCOMPLETE', conflictIds: ['VERSIONS:locations:L1'] },
    });
  });

  it('suggestion alone does not count as a decision', () => {
    const plan = planMerge({ descriptors: [locations], sources });
    expect(plan.conflicts[0]).toMatchObject({ suggestedSourceId: 'a.pabak' });
    expect(resolveMerge({ descriptors: [locations], sources, plan, decisions: [] }).ok).toBe(false);
  });

  it("VERSION picks that version's rows for writes and counts replaced", () => {
    const result = resolve([locations], sources, [
      { kind: 'VERSION', conflictId: 'VERSIONS:locations:L1', sourceId: 'a.pabak' },
    ]);
    expect(result).toMatchObject({
      ok: true,
      value: {
        writes: [
          {
            ref: { root: 'locations', id: 'L1' },
            rows: { locations: [location('L1', 'Склад №2', '2026-02-01')] },
          },
        ],
        deletes: [],
        aliases: [],
        summary: { added: 0, replaced: 1, aliased: 0, identical: 0 },
      },
    });
  });

  it('choosing the working version writes nothing', () => {
    const result = resolve([locations], sources, [
      { kind: 'VERSION', conflictId: 'VERSIONS:locations:L1', sourceId: WORKING_SOURCE },
    ]);
    expect(result).toMatchObject({
      ok: true,
      value: { writes: [], summary: { replaced: 0, identical: 1 } },
    });
  });

  it('unknown sourceId is INVALID', () => {
    const result = resolve([locations], sources, [
      { kind: 'VERSION', conflictId: 'VERSIONS:locations:L1', sourceId: 'nowhere.pabak' },
    ]);
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: ['VERSIONS:locations:L1'] },
    });
  });

  it('decision for unknown conflict id is INVALID', () => {
    const result = resolve([locations], sources, [
      { kind: 'VERSION', conflictId: 'VERSIONS:locations:L1', sourceId: 'a.pabak' },
      { kind: 'VERSION', conflictId: 'VERSIONS:locations:NOPE', sourceId: 'a.pabak' },
    ]);
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: ['VERSIONS:locations:NOPE'] },
    });
  });

  it('a decision of the wrong kind for a conflict is INVALID', () => {
    const result = resolve([locations], sources, [
      {
        kind: 'SAME_RECORD',
        conflictId: 'VERSIONS:locations:L1',
        winner: { root: 'locations', id: 'L1' },
      },
    ]);
    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_DECISIONS_INVALID' } });
  });

  it('two decisions for one conflict are INVALID', () => {
    const decision: MergeDecision = {
      kind: 'VERSION',
      conflictId: 'VERSIONS:locations:L1',
      sourceId: 'a.pabak',
    };
    expect(resolve([locations], sources, [decision, decision])).toMatchObject({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: ['VERSIONS:locations:L1'] },
    });
  });
});

describe('resolveMerge — new and identical aggregates', () => {
  it('fresh aggregates are written and counted added', () => {
    const result = resolve(
      [locations],
      [
        source(WORKING_SOURCE, { locations: [] }),
        source('a.pabak', { locations: [location('L1'), location('L2')] }),
      ],
      [],
    );
    expect(result).toMatchObject({
      ok: true,
      value: { summary: { added: 2, replaced: 0, aliased: 0, identical: 0 } },
    });
    expect(result.ok && result.value.writes.map((write) => write.ref.id)).toEqual(['L1', 'L2']);
  });

  it('identical aggregates are not written', () => {
    const rows = { locations: [location('L1')] };
    const result = resolve(
      [locations],
      [source(WORKING_SOURCE, rows), source('a.pabak', rows)],
      [],
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        writes: [],
        deletes: [],
        summary: { added: 0, replaced: 0, aliased: 0, identical: 1 },
      },
    });
  });

  it('the same fresh aggregate in two copies is written once', () => {
    const rows = { locations: [location('L1')] };
    const result = resolve(
      [locations],
      [source(WORKING_SOURCE, { locations: [] }), source('a.pabak', rows), source('b.pabak', rows)],
      [],
    );
    expect(result.ok && result.value.writes).toHaveLength(1);
  });

  it('plan warnings are carried into the result', () => {
    const document = (id: string): MergeRow => ({
      id,
      document_type_id: 'T',
      number: '7',
      document_date: '2026-01-01',
    });
    const documents: AggregateDescriptor = {
      root: 'documents',
      children: [],
      uniqueKeys: [],
      references: [],
    };
    const result = resolve(
      [documents],
      [
        source(WORKING_SOURCE, { documents: [document('D1')] }),
        source('a.pabak', { documents: [document('D2')] }),
      ],
      [],
    );
    expect(result.ok && result.value.warnings).toHaveLength(1);
  });
});

describe('resolveMerge — unique key collisions', () => {
  const collisionId = 'UNIQUE_KEY:inventory_items:nomenclature_number:["1042"]';

  it('SAME_RECORD with working id as winner deletes nothing in working and aliases loser to winner', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'SAME_RECORD',
          conflictId: collisionId,
          winner: { root: 'inventory_items', id: 'W1' },
        },
      ],
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        writes: [],
        deletes: [],
        aliases: [{ root: 'inventory_items', from: 'C1', to: 'W1' }],
        summary: { added: 0, replaced: 0, aliased: 1, identical: 0 },
      },
    });
  });

  it("SAME_RECORD with the copy's id winner deletes the working record and aliases working id to winner", () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'SAME_RECORD',
          conflictId: collisionId,
          winner: { root: 'inventory_items', id: 'C1' },
        },
      ],
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        deletes: [{ root: 'inventory_items', id: 'W1' }],
        aliases: [{ root: 'inventory_items', from: 'W1', to: 'C1' }],
        summary: { added: 1, aliased: 1 },
      },
    });
    expect(result.ok && result.value.writes.map((write) => write.ref.id)).toEqual(['C1']);
  });

  it('SAME_RECORD with a winner outside the members is INVALID', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'SAME_RECORD',
          conflictId: collisionId,
          winner: { root: 'inventory_items', id: 'X' },
        },
      ],
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: [collisionId] },
    });
  });

  it("after SAME_RECORD the loser's own VERSIONS conflict needs no decision", () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042', 'Версія A')] }),
        source('b.pabak', { inventory_items: [item('C1', '1042', 'Версія B')] }),
      ],
      [
        {
          kind: 'SAME_RECORD',
          conflictId: collisionId,
          winner: { root: 'inventory_items', id: 'W1' },
        },
      ],
    );
    expect(result).toMatchObject({
      ok: true,
      value: { writes: [], aliases: [{ root: 'inventory_items', from: 'C1', to: 'W1' }] },
    });
  });

  it('a stale decision for a moot VERSIONS conflict is ignored', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042', 'Версія A')] }),
        source('b.pabak', { inventory_items: [item('C1', '1042', 'Версія B')] }),
      ],
      [
        {
          kind: 'SAME_RECORD',
          conflictId: collisionId,
          winner: { root: 'inventory_items', id: 'W1' },
        },
        { kind: 'VERSION', conflictId: 'VERSIONS:inventory_items:C1', sourceId: 'nowhere.pabak' },
      ],
    );
    expect(result.ok).toBe(true);
  });

  it('DISTINCT with a new key value writes the changed row', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'DISTINCT',
          conflictId: collisionId,
          newKeyValues: [{ ref: { root: 'inventory_items', id: 'C1' }, values: ['1043'] }],
        },
      ],
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        writes: [
          {
            ref: { root: 'inventory_items', id: 'C1' },
            rows: { inventory_items: [item('C1', '1043')] },
          },
        ],
        aliases: [],
        summary: { added: 1 },
      },
    });
  });

  it('DISTINCT changing a working-only record writes it as replaced', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'DISTINCT',
          conflictId: collisionId,
          newKeyValues: [{ ref: { root: 'inventory_items', id: 'W1' }, values: ['1044'] }],
        },
      ],
    );
    expect(result).toMatchObject({ ok: true, value: { summary: { added: 1, replaced: 1 } } });
    expect(result.ok && result.value.writes.map((write) => write.ref.id)).toEqual(['C1', 'W1']);
  });

  it('DISTINCT leaving equal values is INVALID', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [{ kind: 'DISTINCT', conflictId: collisionId, newKeyValues: [] }],
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: [collisionId] },
    });
  });

  it('DISTINCT with a new value equal to the other member is INVALID', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [
        {
          kind: 'DISTINCT',
          conflictId: collisionId,
          newKeyValues: [{ ref: { root: 'inventory_items', id: 'C1' }, values: ['1042'] }],
        },
      ],
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'MERGE_DECISIONS_INVALID' } });
  });

  it('a collision without a decision is INCOMPLETE', () => {
    const result = resolve(
      [inventoryItems],
      [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
      [],
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INCOMPLETE', conflictIds: [collisionId] },
    });
  });
});

describe('resolveMerge — chains of «same record» decisions', () => {
  const twoKeys: AggregateDescriptor = {
    root: 'inventory_items',
    children: [],
    uniqueKeys: [
      { name: 'nomenclature_number', columns: ['nomenclature_number'] },
      { name: 'inventory_number', columns: ['inventory_number'] },
    ],
    references: [],
  };
  const row = (id: string, nomenclature: string, inventoryNumber: string): MergeRow => ({
    id,
    nomenclature_number: nomenclature,
    inventory_number: inventoryNumber,
    updated_at: '2026-01-01',
  });
  const byNomenclature = 'UNIQUE_KEY:inventory_items:nomenclature_number:["1"]';
  const byInventory = 'UNIQUE_KEY:inventory_items:inventory_number:["X"]';
  const ref = (id: string) => ({ root: 'inventory_items', id });

  it('aliases are followed to the surviving id', () => {
    const result = resolve(
      [twoKeys],
      [
        source(WORKING_SOURCE, { inventory_items: [row('W1', '1', 'X')] }),
        source('a.pabak', { inventory_items: [row('C1', '1', 'Y'), row('C2', '2', 'X')] }),
      ],
      [
        { kind: 'SAME_RECORD', conflictId: byNomenclature, winner: ref('W1') },
        { kind: 'SAME_RECORD', conflictId: byInventory, winner: ref('C2') },
      ],
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        aliases: [
          { from: 'C1', to: 'C2' },
          { from: 'W1', to: 'C2' },
        ],
        deletes: [{ root: 'inventory_items', id: 'W1' }],
      },
    });
  });

  it('two aliases that point at each other are INVALID', () => {
    const result = resolve(
      [twoKeys],
      [
        source(WORKING_SOURCE, { inventory_items: [row('W1', '1', 'X')] }),
        source('a.pabak', { inventory_items: [row('C1', '1', 'X')] }),
      ],
      [
        { kind: 'SAME_RECORD', conflictId: byNomenclature, winner: ref('W1') },
        { kind: 'SAME_RECORD', conflictId: byInventory, winner: ref('C1') },
      ],
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'MERGE_DECISIONS_INVALID', conflictIds: [byInventory, byNomenclature] },
    });
  });

  it('one «same record» decision makes the twin collision moot', () => {
    const result = resolve(
      [twoKeys],
      [
        source(WORKING_SOURCE, { inventory_items: [row('W1', '1', 'X')] }),
        source('a.pabak', { inventory_items: [row('C1', '1', 'X')] }),
      ],
      [{ kind: 'SAME_RECORD', conflictId: byNomenclature, winner: ref('W1') }],
    );
    expect(result).toMatchObject({ ok: true, value: { aliases: [{ from: 'C1', to: 'W1' }] } });
  });
});
