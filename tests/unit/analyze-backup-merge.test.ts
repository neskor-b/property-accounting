import { describe, expect, it } from 'vitest';
import { err, ok } from '../../src/domain/result';
import { AnalyzeBackupMerge } from '../../src/application/data-merge/analyze-backup-merge';
import {
  FakeReader,
  FakeStore,
  loadedCopy,
  location,
  locationsDescriptor,
  templatesDescriptor,
  workingSource,
} from '../support/data-merge-fakes';

describe('AnalyzeBackupMerge', () => {
  it('analysis of an unchanged copy reports nothingNew true', async () => {
    const tables = { locations: [location('L1')] };
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({ '/copies/a.pabak': ok(loadedCopy('/copies/a.pabak', tables)) }),
      store: new FakeStore(workingSource(tables)),
    });

    const result = await analyze.execute({ paths: ['/copies/a.pabak'] });

    expect(result).toMatchObject({
      ok: true,
      value: {
        nothingNew: true,
        conflicts: [],
        sources: [
          { path: '/copies/a.pabak', fileName: 'a.pabak', fresh: 0, identical: 1, conflicting: 0 },
        ],
      },
    });
  });

  it('a copy with a new record is not «nothing new»', async () => {
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({
        '/copies/a.pabak': ok(loadedCopy('/copies/a.pabak', { locations: [location('L2')] })),
      }),
      store: new FakeStore(workingSource({ locations: [location('L1')] })),
    });

    const result = await analyze.execute({ paths: ['/copies/a.pabak'] });

    expect(result).toMatchObject({
      ok: true,
      value: { nothingNew: false, sources: [{ fresh: 1 }] },
    });
  });

  it('duplicate paths are read once', async () => {
    const reader = new FakeReader({
      '/copies/a.pabak': ok(loadedCopy('/copies/a.pabak', { locations: [] })),
    });
    const analyze = new AnalyzeBackupMerge({
      reader,
      store: new FakeStore(workingSource({ locations: [] })),
    });

    await analyze.execute({ paths: ['/copies/a.pabak', '/copies/a.pabak'] });

    expect(reader.reads).toEqual(['/copies/a.pabak']);
  });

  it('the first unreadable copy fails the analysis and names its file', async () => {
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({
        '/copies/a.pabak': ok(loadedCopy('/copies/a.pabak', { locations: [] })),
        '/copies/bad.pabak': err({
          code: 'MERGE_SOURCE_INVALID',
          message: 'Файл «bad.pabak» пошкоджено',
          path: '/copies/bad.pabak',
        }),
      }),
      store: new FakeStore(workingSource({ locations: [] })),
    });

    const result = await analyze.execute({ paths: ['/copies/a.pabak', '/copies/bad.pabak'] });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'MERGE_SOURCE_INVALID', path: '/copies/bad.pabak' },
    });
  });

  it('a conflict carries both versions and a BLOB is described, never sent as bytes', async () => {
    const template = (bytes: number[]) => ({
      id: 'T1',
      name: 'Шаблон',
      source_bytes: new Uint8Array(bytes),
      updated_at: '2026-01-01',
    });
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({
        '/copies/a.pabak': ok(
          loadedCopy('/copies/a.pabak', { document_templates: [template([1, 2, 3, 4])] }),
        ),
      }),
      store: new FakeStore(workingSource({ document_templates: [template([1, 2])] }), [
        templatesDescriptor,
      ]),
    });

    const result = await analyze.execute({ paths: ['/copies/a.pabak'] });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [conflict] = result.value.conflicts;
    expect(conflict).toMatchObject({
      kind: 'VERSIONS',
      id: 'VERSIONS:document_templates:T1',
      differingColumns: ['source_bytes'],
    });
    expect(JSON.stringify(result.value)).toContain('файл, 4 байт');
    expect(JSON.stringify(result.value)).toContain('файл, 2 байт');
  });

  it('a unique key collision lists the key columns for the answer form', async () => {
    const items = {
      id: 'x',
    };
    void items;
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({
        '/copies/a.pabak': ok(
          loadedCopy('/copies/a.pabak', {
            inventory_items: [{ id: 'C1', nomenclature_number: '1', updated_at: 'x' }],
          }),
        ),
      }),
      store: new FakeStore(
        workingSource({
          inventory_items: [{ id: 'W1', nomenclature_number: '1', updated_at: 'x' }],
        }),
        [
          {
            root: 'inventory_items',
            children: [],
            uniqueKeys: [{ name: 'nomenclature_number', columns: ['nomenclature_number'] }],
            references: [],
          },
        ],
      ),
    });

    const result = await analyze.execute({ paths: ['/copies/a.pabak'] });

    expect(result).toMatchObject({
      ok: true,
      value: {
        conflicts: [
          {
            kind: 'UNIQUE_KEY',
            keyName: 'nomenclature_number',
            keyColumns: ['nomenclature_number'],
            values: ['1'],
          },
        ],
      },
    });
  });

  it('keeps the descriptor list of the store out of the way when no copy is chosen', async () => {
    const analyze = new AnalyzeBackupMerge({
      reader: new FakeReader({}),
      store: new FakeStore(workingSource({ locations: [] }), [locationsDescriptor]),
    });

    const result = await analyze.execute({ paths: [] });

    expect(result).toMatchObject({ ok: true, value: { sources: [], nothingNew: true } });
  });
});
