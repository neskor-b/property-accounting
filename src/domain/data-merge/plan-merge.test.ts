import { describe, expect, it } from 'vitest';
import {
  WORKING_SOURCE,
  type AggregateDescriptor,
  type MergeRow,
  type MergeSource,
} from './merge-model';
import { planMerge, type VersionsConflict } from './plan-merge';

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
  return plan.conflicts.filter((conflict): conflict is VersionsConflict => conflict.kind === 'VERSIONS');
}

describe('planMerge — new, identical and diverging aggregates', () => {
  it('agg only in one copy is fresh and produces no conflict', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [source(WORKING_SOURCE, { locations: [] }), source('a.pabak', { locations: [location('L1')] })],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([{ sourceId: 'a.pabak', fresh: 1, identical: 0, conflicting: 0 }]);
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
    expect(conflict!.versions.map((version) => version.sourceIds)).toEqual([['WORKING'], ['a.pabak']]);
    expect(plan.perSource).toEqual([{ sourceId: 'a.pabak', fresh: 0, identical: 0, conflicting: 1 }]);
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
      sources: [source(WORKING_SOURCE, { locations: [] }), source('a.pabak', same), source('b.pabak', same)],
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
    expect(plan.perSource).toEqual([{ sourceId: 'a.pabak', fresh: 0, identical: 1, conflicting: 1 }]);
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
    expect(plan.perSource).toEqual([{ sourceId: 'a.pabak', fresh: 0, identical: 2, conflicting: 0 }]);
  });

  it('ignores aggregates that only the working database holds', () => {
    const plan = planMerge({
      descriptors: [locations],
      sources: [source(WORKING_SOURCE, { locations: [location('L1')] }), source('a.pabak', { locations: [] })],
    });
    expect(plan.conflicts).toEqual([]);
    expect(plan.perSource).toEqual([{ sourceId: 'a.pabak', fresh: 0, identical: 0, conflicting: 0 }]);
  });
});
