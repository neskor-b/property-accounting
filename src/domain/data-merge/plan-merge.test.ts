import { describe, expect, it } from 'vitest';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type MergeRow,
  type MergeSource,
} from './merge-model';
import { planMerge, type UniqueKeyConflict, type VersionsConflict } from './plan-merge';

const locations: AggregateDescriptor = {
  root: 'locations',
  children: [],
  uniqueKeys: [],
  references: [],
};

const operations: AggregateDescriptor = {
  root: 'operations',
  children: [
    {
      table: 'operation_lines',
      childColumns: ['operation_id'],
      ownerTable: 'operations',
      ownerColumns: ['id'],
    },
  ],
  uniqueKeys: [],
  references: [],
};

function source(id: string, tables: Record<string, readonly MergeRow[]>): MergeSource {
  return { id, tables };
}

function location(id: string, name = id, updatedAt = '2026-01-01'): MergeRow {
  return { id, name, updated_at: updatedAt };
}

function versionsConflicts(plan: ReturnType<typeof planMerge>): VersionsConflict[] {
  return plan.conflicts.filter(
    (conflict): conflict is VersionsConflict => conflict.kind === 'VERSIONS',
  );
}

describe('planMerge — new, identical and diverging aggregates', () => {
  it('agg only in one copy is fresh and produces no conflict', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [] }),
        source('a.pabak', { locations: [location('L1')] }),
      ],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 1, identical: 0, conflicting: 0 },
    ]);
  });

  it('agg identical in working and copies is identical', () => {
    const rows = { locations: [location('L1')] };
    const plan = planMerge({
      descriptors: [locations],
      sources: [source(WORKING_SOURCE, rows), source('a.pabak', rows), source('b.pabak', rows)],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 1, conflicting: 0 },
      { sourceId: 'b.pabak', fresh: 0, identical: 1, conflicting: 0 },
    ]);
  });

  it('same id different content yields one VERSIONS conflict listing every version once', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [location('L1', 'Склад')] }),
        source('a.pabak', { locations: [location('L1', 'Склад №2')] }),
      ],
    });
    const [conflict] = versionsConflicts(plan);
    expect(plan.conflicts).toHaveLength(1);
    expect(conflict).toMatchObject({
      kind: 'VERSIONS',
      id: 'VERSIONS:locations:L1',
      ref: { root: 'locations', id: 'L1' },
      differingColumns: ['name'],
      childrenDiffer: false,
    });
    expect(conflict!.versions.map((version) => version.sourceIds)).toEqual([
      ['WORKING'],
      ['a.pabak'],
    ]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 0, conflicting: 1 },
    ]);
  });

  it('three sources two identical one different yields two versions', () => {
    const same = { locations: [location('L1', 'Склад')] };
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, same),
        source('a.pabak', same),
        source('b.pabak', { locations: [location('L1', 'Інший')] }),
      ],
    });
    const [conflict] = versionsConflicts(plan);
    expect(conflict!.versions.map((version) => version.sourceIds)).toEqual([
      ['WORKING', 'a.pabak'],
      ['b.pabak'],
    ]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 1, conflicting: 0 },
      { sourceId: 'b.pabak', fresh: 0, identical: 0, conflicting: 1 },
    ]);
  });

  it('absent in working and different in two copies is a conflict', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [] }),
        source('a.pabak', { locations: [location('L1', 'A')] }),
        source('b.pabak', { locations: [location('L1', 'B')] }),
      ],
    });
    expect(versionsConflicts(plan)).toHaveLength(1);
    expect(plan.perSource.map((entry) => entry.conflicting)).toEqual([1, 1]);
  });

  it('absent in working and equal in two copies is fresh for both', () => {
    const same = { locations: [location('L1')] };
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [] }),
        source('a.pabak', same),
        source('b.pabak', same),
      ],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource.map((entry) => entry.fresh)).toEqual([1, 1]);
  });

  it('suggestion is the strictly newest updated_at', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [location('L1', 'Старе', '2026-01-01')] }),
        source('a.pabak', { locations: [location('L1', 'Нове', '2026-03-01')] }),
        source('b.pabak', { locations: [location('L1', 'Середнє', '2026-02-01')] }),
      ],
    });
    expect(versionsConflicts(plan)[0]!.suggestedSourceId).toBe('a.pabak');
  });

  it('suggestion prefers the working database when it holds the newest version', () => {
    const newest = { locations: [location('L1', 'Нове', '2026-03-01')] };
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, newest),
        source('a.pabak', newest),
        source('b.pabak', { locations: [location('L1', 'Старе', '2026-01-01')] }),
      ],
    });
    expect(versionsConflicts(plan)[0]!.suggestedSourceId).toBe(WORKING_SOURCE);
  });

  it('equal newest updated_at gives suggestion null', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [location('L1', 'А', '2026-03-01')] }),
        source('a.pabak', { locations: [location('L1', 'Б', '2026-03-01')] }),
      ],
    });
    expect(versionsConflicts(plan)[0]!.suggestedSourceId).toBeNull();
  });

  it('missing updated_at gives suggestion null', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [{ id: 'L1', name: 'А' }] }),
        source('a.pabak', { locations: [{ id: 'L1', name: 'Б' }] }),
      ],
    });
    expect(versionsConflicts(plan)[0]!.suggestedSourceId).toBeNull();
  });

  it('child rows differing alone gives childrenDiffer true and empty differingColumns', () => {
    const root = { id: 'O1', note: 'same', updated_at: '2026-01-01' };
    const plan = planMerge({
      descriptors: [operations],
      sources: [
        source(WORKING_SOURCE, {
          operations: [root],
          operation_lines: [{ id: 'l1', operation_id: 'O1', quantity: 1000 }],
        }),
        source('a.pabak', {
          operations: [root],
          operation_lines: [{ id: 'l1', operation_id: 'O1', quantity: 2000 }],
        }),
      ],
    });
    const [conflict] = versionsConflicts(plan);
    expect(conflict).toMatchObject({ childrenDiffer: true, differingColumns: [] });
  });

  it('children belong to the aggregate of their owner only', () => {
    const plan = planMerge({
      descriptors: [operations],
      sources: [
        source(WORKING_SOURCE, {
          operations: [{ id: 'O1' }, { id: 'O2' }],
          operation_lines: [
            { id: 'l1', operation_id: 'O1' },
            { id: 'l2', operation_id: 'O2' },
          ],
        }),
        source('a.pabak', {
          operations: [{ id: 'O1' }, { id: 'O2' }],
          operation_lines: [
            { id: 'l1', operation_id: 'O1' },
            { id: 'l2', operation_id: 'O2' },
            { id: 'l3', operation_id: 'O2' },
          ],
        }),
      ],
    });
    const conflicts = versionsConflicts(plan);
    expect(conflicts.map((conflict) => conflict.ref.id)).toEqual(['O2']);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 1, conflicting: 1 },
    ]);
  });

  it('result is identical for any order of sources', () => {
    const working = source(WORKING_SOURCE, { locations: [location('L1', 'W'), location('L2')] });
    const a = source('a.pabak', { locations: [location('L1', 'A'), location('L3')] });
    const b = source('b.pabak', { locations: [location('L1', 'B')] });
    const forward = planMerge({ descriptors: [locations], sources: [working, a, b] });
    const backward = planMerge({ descriptors: [locations], sources: [b, a, working] });
    expect(backward).toEqual(forward);
  });

  it('selecting the same copy twice equals selecting it once', () => {
    const working = source(WORKING_SOURCE, { locations: [location('L1', 'W')] });
    const copy = source('a.pabak', { locations: [location('L1', 'A'), location('L2')] });
    const once = planMerge({ descriptors: [locations], sources: [working, copy] });
    const twice = planMerge({ descriptors: [locations], sources: [working, copy, copy] });
    expect(twice).toEqual(once);
  });

  it('a copy identical to working yields no conflicts and fresh 0', () => {
    const rows = { locations: [location('L1'), location('L2')] };
    const plan = planMerge({
      descriptors: [locations],
      sources: [source(WORKING_SOURCE, rows), source('a.pabak', rows)],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 2, conflicting: 0 },
    ]);
  });

  it('ignores aggregates that only the working database holds', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [
        source(WORKING_SOURCE, { locations: [location('L1')] }),
        source('a.pabak', { locations: [] }),
      ],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([
      { sourceId: 'a.pabak', fresh: 0, identical: 0, conflicting: 0 },
    ]);
  });
});

const inventoryItems: AggregateDescriptor = {
  root: 'inventory_items',
  children: [],
  uniqueKeys: [
    { name: 'nomenclature_number', columns: ['nomenclature_number'] },
    { name: 'inventory_number', columns: ['inventory_number'] },
  ],
  references: [],
};

const documents: AggregateDescriptor = {
  root: 'documents',
  children: [],
  uniqueKeys: [],
  references: [],
};

function item(id: string, nomenclature: string, inventoryNumber: string | null = null): MergeRow {
  return {
    id,
    nomenclature_number: nomenclature,
    inventory_number: inventoryNumber,
    updated_at: '2026-01-01',
  };
}

function uniqueConflicts(plan: ReturnType<typeof planMerge>): UniqueKeyConflict[] {
  return plan.conflicts.filter(
    (conflict): conflict is UniqueKeyConflict => conflict.kind === 'UNIQUE_KEY',
  );
}

describe('planMerge — unique key collisions and warnings', () => {
  it('distinct ids with same nomenclature_number yield a UNIQUE_KEY conflict', () => {
    const plan = planMerge({
      descriptors: [inventoryItems],
      sources: [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] }),
        source('a.pabak', { inventory_items: [item('C1', '1042')] }),
      ],
    });
    const [conflict] = uniqueConflicts(plan);
    expect(plan.conflicts).toHaveLength(1);
    expect(conflict).toMatchObject({
      kind: 'UNIQUE_KEY',
      id: 'UNIQUE_KEY:inventory_items:nomenclature_number:["1042"]',
      root: 'inventory_items',
      keyName: 'nomenclature_number',
      values: ['1042'],
    });
    expect(conflict!.members.map((member) => member.ref.id)).toEqual(['C1', 'W1']);
  });

  it('NULL inventory_number never collides', () => {
    const plan = planMerge({
      descriptors: [inventoryItems],
      sources: [
        source(WORKING_SOURCE, { inventory_items: [item('W1', '1', null)] }),
        source('a.pabak', { inventory_items: [item('C1', '2', null)] }),
      ],
    });
    expect(plan.conflicts).toEqual([]);
  });

  it('collision is found through a non-suggested version', () => {
    const older = { ...item('X', '1'), updated_at: '2026-01-01' };
    const newer = { ...item('X', '2'), updated_at: '2026-02-01' };
    const plan = planMerge({
      descriptors: [inventoryItems],
      sources: [
        source(WORKING_SOURCE, { inventory_items: [older] }),
        source('a.pabak', { inventory_items: [newer, item('Y', '1')] }),
      ],
    });
    const collisions = uniqueConflicts(plan);
    expect(collisions.map((conflict) => conflict.values)).toEqual([['1']]);
    const [members] = collisions.map((conflict) => conflict.members);
    expect(members!.find((member) => member.ref.id === 'X')!.versions).toHaveLength(2);
  });

  it('same id in two sources never collides with itself', () => {
    const plan = planMerge({
      descriptors: [inventoryItems],
      sources: [
        source(WORKING_SOURCE, { inventory_items: [item('A', '1')] }),
        source('a.pabak', { inventory_items: [item('A', '1')] }),
      ],
    });
    expect(plan.conflicts).toEqual([]);
  });

  it('two documents of one type with same number and date give a warning not a conflict', () => {
    const document = (id: string, number: string | null = '7'): MergeRow => ({
      id,
      document_type_id: 'T1',
      number,
      document_date: '2026-05-01',
    });
    const plan = planMerge({
      descriptors: [documents],
      sources: [
        source(WORKING_SOURCE, { documents: [document('D1')] }),
        source('a.pabak', { documents: [document('D2')] }),
      ],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.warnings).toEqual([
      {
        kind: 'POSSIBLE_DUPLICATE_DOCUMENT',
        refs: [
          { root: 'documents', id: 'D1' },
          { root: 'documents', id: 'D2' },
        ],
      },
    ]);
  });

  it('documents without a number never warn', () => {
    const document = (id: string): MergeRow => ({
      id,
      document_type_id: 'T1',
      number: null,
      document_date: '2026-05-01',
    });
    const plan = planMerge({
      descriptors: [documents],
      sources: [
        source(WORKING_SOURCE, { documents: [document('D1')] }),
        source('a.pabak', { documents: [document('D2')] }),
      ],
    });
    expect(plan.warnings).toEqual([]);
  });

  it('documents of different types or dates never warn', () => {
    const plan = planMerge({
      descriptors: [documents],
      sources: [
        source(WORKING_SOURCE, {
          documents: [
            { id: 'D1', document_type_id: 'T1', number: '7', document_date: '2026-05-01' },
          ],
        }),
        source('a.pabak', {
          documents: [
            { id: 'D2', document_type_id: 'T2', number: '7', document_date: '2026-05-01' },
            { id: 'D3', document_type_id: 'T1', number: '7', document_date: '2026-05-02' },
          ],
        }),
      ],
    });
    expect(plan.warnings).toEqual([]);
  });

  it('plan ids are stable across source order', () => {
    const working = source(WORKING_SOURCE, { inventory_items: [item('W1', '1042')] });
    const a = source('a.pabak', { inventory_items: [item('C1', '1042')] });
    const b = source('b.pabak', { inventory_items: [item('C2', '1042')] });
    const forward = planMerge({ descriptors: [inventoryItems], sources: [working, a, b] });
    const backward = planMerge({ descriptors: [inventoryItems], sources: [b, a, working] });
    expect(backward).toEqual(forward);
    expect(uniqueConflicts(forward)[0]!.members.map((member) => member.ref.id)).toEqual([
      'C1',
      'C2',
      'W1',
    ]);
  });
});
