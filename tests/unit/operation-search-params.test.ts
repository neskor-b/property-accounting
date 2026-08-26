import { describe, expect, it } from 'vitest';
import { operationSearchParamsSchema } from '../../src/features/operations/model/operation-search-params';

describe('operationSearchParamsSchema', () => {
  it('порожній маршрут дає першу сторінку без жодного фільтра', () => {
    expect(operationSearchParamsSchema.parse({})).toEqual({ page: 1 });
  });

  it('сміття у фільтрі стану ігнорується, а не ламає маршрут', () => {
    expect(operationSearchParamsSchema.parse({ state: 'МАЙЖЕ' }).state).toBeUndefined();
  });

  it('стан ALL у маршруті не зберігається: відсутність і є «усі»', () => {
    expect(operationSearchParamsSchema.parse({ state: 'ALL' }).state).toBeUndefined();
  });

  it('порожній рядок дати не є фільтром', () => {
    expect(operationSearchParamsSchema.parse({ dateFrom: '   ' }).dateFrom).toBeUndefined();
  });

  it('сторінка нижче одиниці повертається до першої', () => {
    expect(operationSearchParamsSchema.parse({ page: 0 }).page).toBe(1);
  });

  it('editedOnly читається з маршруту', () => {
    expect(operationSearchParamsSchema.parse({ editedOnly: true }).editedOnly).toBe(true);
  });
});
