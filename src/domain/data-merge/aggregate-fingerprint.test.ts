import { describe, expect, it } from 'vitest';
import { fingerprintAggregate } from './aggregate-fingerprint';

describe('fingerprintAggregate', () => {
  it('equal for same rows in different row and key order', () => {
    const first = {
      operations: [{ id: 'a', note: 'x' }],
      operation_lines: [
        { id: 'l1', operation_id: 'a' },
        { id: 'l2', operation_id: 'a' },
      ],
    };
    const second = {
      operation_lines: [
        { operation_id: 'a', id: 'l2' },
        { operation_id: 'a', id: 'l1' },
      ],
      operations: [{ note: 'x', id: 'a' }],
    };
    expect(fingerprintAggregate(first)).toBe(fingerprintAggregate(second));
  });

  it('differs when a child row differs', () => {
    const base = {
      locations: [{ id: 'a' }],
      location_person_assignments: [{ location_id: 'a', person_id: 'p1' }],
    };
    const changed = {
      locations: [{ id: 'a' }],
      location_person_assignments: [{ location_id: 'a', person_id: 'p2' }],
    };
    expect(fingerprintAggregate(base)).not.toBe(fingerprintAggregate(changed));
  });

  it('differs when a BLOB differs by one byte', () => {
    const first = { document_templates: [{ id: 't', body: new Uint8Array([1, 2, 3]) }] };
    const second = { document_templates: [{ id: 't', body: new Uint8Array([1, 2, 4]) }] };
    expect(fingerprintAggregate(first)).not.toBe(fingerprintAggregate(second));
  });

  it('equal for BLOBs with the same bytes', () => {
    const first = { document_templates: [{ id: 't', body: new Uint8Array([1, 2, 3]) }] };
    const second = { document_templates: [{ id: 't', body: new Uint8Array([1, 2, 3]) }] };
    expect(fingerprintAggregate(first)).toBe(fingerprintAggregate(second));
  });

  it("distinguishes the number 1 from the string '1' and from null", () => {
    const number = fingerprintAggregate({ t: [{ id: 'a', v: 1 }] });
    const text = fingerprintAggregate({ t: [{ id: 'a', v: '1' }] });
    const empty = fingerprintAggregate({ t: [{ id: 'a', v: null }] });
    expect(new Set([number, text, empty]).size).toBe(3);
  });

  it('distinguishes a text value from a BLOB with the same hex', () => {
    const text = fingerprintAggregate({ t: [{ id: 'a', v: '0102' }] });
    const blob = fingerprintAggregate({ t: [{ id: 'a', v: new Uint8Array([1, 2]) }] });
    expect(text).not.toBe(blob);
  });

  it('ignores nothing: updated_at participates', () => {
    const first = { locations: [{ id: 'a', updated_at: '2026-01-01' }] };
    const second = { locations: [{ id: 'a', updated_at: '2026-01-02' }] };
    expect(fingerprintAggregate(first)).not.toBe(fingerprintAggregate(second));
  });

  it('distinguishes a row moved to another table', () => {
    const first = { a: [{ id: '1' }], b: [] };
    const second = { a: [], b: [{ id: '1' }] };
    expect(fingerprintAggregate(first)).not.toBe(fingerprintAggregate(second));
  });
});
