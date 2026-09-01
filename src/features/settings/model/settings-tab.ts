import { z } from 'zod';

// Сім розділів §8.5 у порядку спеки: два конструктори типів, потім пʼять довідників. Типова
// вкладка — `operation-types`, перший розділ переліку §8.5. Вкладку `document-types` додає
// Задача 7 разом із її панеллю: значення схеми без панелі було б мертвим кодом.
export const settingsTabSchema = z.enum([
  'operation-types',
  'document-types',
  'locations',
  'persons',
  'statuses',
  'books',
  'registers',
]);

export type SettingsTab = z.infer<typeof settingsTabSchema>;

// `.default` лишає `search` необов'язковим для викликачів: посилання на екран налаштувань
// не мусить називати вкладку.
export const settingsSearchParamsSchema = z.object({
  tab: settingsTabSchema.catch('operation-types').default('operation-types'),
});

export type SettingsSearchParams = z.infer<typeof settingsSearchParamsSchema>;

// Ant Design віддає активовану вкладку звичайним рядком; звуження належить сюди, не JSX.
export function toSettingsTab(value: string): SettingsTab {
  return settingsTabSchema.catch('operation-types').parse(value);
}
