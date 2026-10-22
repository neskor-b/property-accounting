import { describe, expect, it } from 'vitest';
import { ReferenceResolver } from '../../src/domain/excel-import/import-references';
import type { CatalogReference } from '../../src/domain/excel-import/import-fields';

const lists = {
  LOCATION: [
    { id: 'l1', name: 'Склад', isActive: true },
    { id: 'l2', name: 'Старий склад', isActive: false },
  ] satisfies CatalogReference[],
  PERSON: [] satisfies CatalogReference[],
  BOOK: [] satisfies CatalogReference[],
  CATEGORY: [] satisfies CatalogReference[],
  SOURCE: [] satisfies CatalogReference[],
};

describe('ReferenceResolver', () => {
  it('finds an active record by folded name', () => {
    const resolver = new ReferenceResolver(lists, []);
    expect(resolver.resolve({ field: 'LOCATION', text: '  склад ', row: 2 })).toEqual({
      kind: 'TARGET',
      target: { kind: 'EXISTING', id: 'l1' },
    });
    expect(resolver.problems()).toEqual([]);
  });

  it('reads an empty text as no value', () => {
    expect(new ReferenceResolver(lists, []).resolve({ field: 'PERSON', text: '', row: 2 })).toEqual(
      { kind: 'EMPTY' },
    );
  });

  it('refuses a deactivated record', () => {
    const outcome = new ReferenceResolver(lists, []).resolve({
      field: 'LOCATION',
      text: 'Старий склад',
      row: 2,
    });
    expect(outcome).toEqual({ kind: 'INACTIVE', name: 'Старий склад' });
  });

  it('plans to create an unknown record by default and reports it once for all rows', () => {
    const resolver = new ReferenceResolver(lists, []);
    resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 });
    const outcome = resolver.resolve({ field: 'LOCATION', text: 'новий  склад', row: 5 });
    expect(outcome.kind).toBe('TARGET');
    expect(resolver.problems()).toEqual([
      {
        field: 'LOCATION',
        name: 'Новий склад',
        foldedName: 'новий склад',
        rowCount: 2,
        effective: { kind: 'CREATE' },
      },
    ]);
    expect(resolver.rejected()).toEqual([]);
  });

  it('skips the rows of a name the user chose to skip', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'SKIP_ROWS' } },
    ]);
    expect(resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 })).toEqual({
      kind: 'SKIP',
    });
  });

  it('maps an unknown name to an existing active record the user picked', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'l1' } },
    ]);
    expect(resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 })).toEqual({
      kind: 'TARGET',
      target: { kind: 'EXISTING', id: 'l1' },
    });
    expect(resolver.problems()[0]?.effective).toEqual({ kind: 'USE_EXISTING', id: 'l1' });
  });

  it('rejects a decision that points to a missing or deactivated record', () => {
    const resolver = new ReferenceResolver(lists, [
      { field: 'LOCATION', name: 'новий склад', action: { kind: 'USE_EXISTING', id: 'l2' } },
      { field: 'PERSON', name: 'ніхто', action: { kind: 'CREATE' } },
    ]);
    resolver.resolve({ field: 'LOCATION', text: 'Новий склад', row: 2 });
    expect(resolver.rejected()).toEqual([
      { field: 'LOCATION', name: 'новий склад' },
      { field: 'PERSON', name: 'ніхто' },
    ]);
  });
});
