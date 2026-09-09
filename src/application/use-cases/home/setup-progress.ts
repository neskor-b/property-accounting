import type { ConfigurationCountsDto } from '../../ports/home-query-repository';

/**
 * Стан налаштування обліку — похідний, без власного стану (рішення 95): крок
 * виконано, якщо у відповідній таблиці є хоч один активний запис. Тому після
 * заміни робочої бази прогрес повертається сам, без окремого коду.
 */
export type SetupStepId =
  | 'statuses'
  | 'document-types'
  | 'operation-types'
  | 'locations';

export type SetupStepDto = {
  readonly id: SetupStepId;
  readonly done: boolean;
};

export type SetupProgressDto = {
  readonly complete: boolean;
  readonly steps: readonly SetupStepDto[];
};

/**
 * Порядок кроків диктує не подання, а зовнішні ключі: маршрут типу документа
 * потребує статусів, перелік допустимих підстав типу операції потребує типів
 * документів, а `balances.location_id NOT NULL` не дає залишку існувати без
 * місця. Саме цей невидимий ланцюг чек-ліст і показує.
 */
export function resolveSetupProgress(counts: ConfigurationCountsDto): SetupProgressDto {
  const steps: readonly SetupStepDto[] = [
    { id: 'statuses', done: counts.activeStatusCount > 0 },
    { id: 'document-types', done: counts.activeDocumentTypeCount > 0 },
    { id: 'operation-types', done: counts.activeOperationTypeCount > 0 },
    { id: 'locations', done: counts.activeLocationCount > 0 },
  ];

  return { complete: steps.every((step) => step.done), steps };
}
