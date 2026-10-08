import { describe, expect, it } from 'vitest';
import {
  buildRenderData,
  discardUnknownValues,
  validateGenerationValues,
  type GenerationValues,
} from '../../src/domain/document-templates/generation-values';
import type { TemplateForm } from '../../src/domain/document-templates/template-form';

const form: TemplateForm = {
  fields: ['ПІБ', 'constructor'],
  lists: [{ name: 'Позиції', columns: ['Назва', 'Кількість', '__proto__'] }],
};

describe('document template generation values', () => {
  it('rejects an unknown field', () => {
    expect(validateGenerationValues(form, { fields: { Видалене: 'x' }, lists: {} })).toMatchObject({
      ok: false,
      error: { keys: ['Видалене'] },
    });
  });

  it('rejects an unknown column', () => {
    expect(
      validateGenerationValues(form, { fields: {}, lists: { Позиції: [{ Видалена: 'x' }] } }),
    ).toMatchObject({
      ok: false,
      error: { keys: ['Видалена'] },
    });
  });

  it('rejects an unknown list and non-string runtime field or cell values', () => {
    expect(validateGenerationValues(form, { fields: {}, lists: { Видалений: [] } })).toMatchObject({
      ok: false,
      error: { keys: ['Видалений'] },
    });
    expect(
      validateGenerationValues(form, { fields: { ПІБ: 7 } as never, lists: {} }),
    ).toMatchObject({ ok: false, error: { keys: ['ПІБ'] } });
    expect(
      validateGenerationValues(form, { fields: {}, lists: { Позиції: [{ Назва: 7 }] } as never }),
    ).toMatchObject({ ok: false, error: { keys: ['Назва'] } });
  });

  it('accepts empty strings', () => {
    const values: GenerationValues = { fields: { ПІБ: '' }, lists: { Позиції: [{ Назва: '' }] } };
    expect(validateGenerationValues(form, values)).toEqual({ ok: true, value: values });
  });

  it('fills missing columns with empty strings', () => {
    const rendered = buildRenderData(form, { fields: {}, lists: { Позиції: [{ Назва: 'Стіл' }] } });
    expect(rendered).toMatchObject({
      ПІБ: '',
      constructor: '',
      Позиції: [{ Назва: 'Стіл', Кількість: '' }],
    });
    expect(Object.hasOwn((rendered.Позиції as object[])[0], '__proto__')).toBe(true);
  });

  it('discards values of removed tags and names them', () => {
    expect(
      discardUnknownValues(form, {
        fields: { ПІБ: 'Олена', Видалене: 'x' },
        lists: { Позиції: [{ Назва: 'Стіл', Видалена: 'y' }], Старий: [] },
      }),
    ).toEqual({
      values: { fields: { ПІБ: 'Олена' }, lists: { Позиції: [{ Назва: 'Стіл' }] } },
      discardedLabels: ['Видалене', 'Видалена', 'Старий'],
    });
  });

  it('uses only own values for prototype-shaped tag names', () => {
    const values = {
      fields: JSON.parse('{"constructor":"Командир"}'),
      lists: { Позиції: [JSON.parse('{"__proto__":"Код"}')] },
    } as GenerationValues;
    const rendered = buildRenderData(form, values);
    expect(Object.getOwnPropertyDescriptor(rendered, 'constructor')?.value).toBe('Командир');
    expect(
      Object.getOwnPropertyDescriptor((rendered.Позиції as object[])[0], '__proto__')?.value,
    ).toBe('Код');
    expect(buildRenderData(form, { fields: {}, lists: {} }).constructor).toBe('');
  });
});
