import { describe, expect, it } from 'vitest';
import { checkFieldRole, roleKindForFieldKind, roleNameTaken, templateRoleName } from '../../src/domain/document-templates';

describe('template roles', () => {
  it('trims a role name and accepts 1..100 characters', () => {
    expect(templateRoleName('  Здав ')).toEqual({ ok: true, value: 'Здав' });
    expect(templateRoleName('я'.repeat(100)).ok).toBe(true);
  });

  it('rejects an empty or a 101-character role name', () => {
    for (const raw of ['   ', 'я'.repeat(101)]) {
      expect(templateRoleName(raw)).toEqual({
        ok: false,
        error: { code: 'TEMPLATE_ROLE_NAME_INVALID', message: 'Назва ролі має містити від 1 до 100 символів' },
      });
    }
  });

  it('finds a taken name case-insensitively within one scope only', () => {
    const roles = [{ id: 'r1', list: null, name: 'Здав', kind: 'PERSON' as const }];
    expect(roleNameTaken({ roles, list: null, name: 'ЗДАВ' })).toBe(true);
    expect(roleNameTaken({ roles, list: 'Позиції', name: 'Здав' })).toBe(false);
    expect(roleNameTaken({ roles, list: null, name: 'здав', exceptId: 'r1' })).toBe(false);
  });

  it('maps field kinds to role kinds', () => {
    expect(roleKindForFieldKind('RESPONSIBLE_PERSON')).toBe('PERSON');
    expect(roleKindForFieldKind('PERSON_ATTRIBUTE')).toBe('PERSON');
    expect(roleKindForFieldKind('INVENTORY_PRICE')).toBe('INVENTORY');
    expect(roleKindForFieldKind('DATE')).toBeNull();
    expect(roleKindForFieldKind('TEXT')).toBeNull();
  });

  it('rejects a role of another kind', () => {
    const role = { id: 'r1', list: null, name: 'Майно', kind: 'INVENTORY' as const };
    expect(checkFieldRole({ address: { list: null, name: 'ПІБ' }, fieldKind: 'RESPONSIBLE_PERSON', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_KIND_MISMATCH' } });
  });

  it('rejects a role of another scope', () => {
    const role = { id: 'r1', list: 'Позиції', name: 'Здав', kind: 'PERSON' as const };
    expect(checkFieldRole({ address: { list: null, name: 'ПІБ' }, fieldKind: 'RESPONSIBLE_PERSON', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_SCOPE_MISMATCH' } });
  });

  it('rejects a role for a kind that takes none', () => {
    const role = { id: 'r1', list: null, name: 'Здав', kind: 'PERSON' as const };
    expect(checkFieldRole({ address: { list: null, name: 'Дата' }, fieldKind: 'DATE', role }))
      .toMatchObject({ ok: false, error: { code: 'TEMPLATE_ROLE_KIND_MISMATCH' } });
  });

  it('accepts a matching role', () => {
    const role = { id: 'r1', list: null, name: 'Здав', kind: 'PERSON' as const };
    expect(checkFieldRole({ address: { list: null, name: 'ПІБ' }, fieldKind: 'RESPONSIBLE_PERSON', role }).ok).toBe(true);
  });
});
