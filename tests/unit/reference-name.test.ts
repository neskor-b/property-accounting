import { describe, expect, it } from 'vitest';
import { normalizeReferenceName } from '../../src/domain/reference-name';

describe('normalizeReferenceName', () => {
  it('trims the name', () => {
    expect(normalizeReferenceName('  Склад №1 ')).toEqual({ ok: true, value: 'Склад №1' });
  });

  it('rejects an empty or blank name', () => {
    for (const name of ['', '   ', '\t\n']) {
      expect(normalizeReferenceName(name)).toEqual({
        ok: false,
        error: {
          code: 'REFERENCE_NAME_REQUIRED',
          message: 'Назва довідникового запису є обов’язковою',
        },
      });
    }
  });
});
