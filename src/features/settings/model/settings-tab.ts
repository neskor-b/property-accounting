import { z } from 'zod';

// Пʼять вкладок цього зрізу (9a): довідники. Задача 9b додасть 'operation-types' і
// 'document-types' і перенесе типову вкладку на них — не турбота цієї задачі.
export const settingsTabSchema = z.enum(['locations', 'persons', 'statuses', 'books', 'registers']);

export type SettingsTab = z.infer<typeof settingsTabSchema>;

// `.default` лишає `search` необов'язковим для викликачів: посилання на екран налаштувань
// не мусить називати вкладку.
export const settingsSearchParamsSchema = z.object({
  tab: settingsTabSchema.catch('locations').default('locations'),
});

export type SettingsSearchParams = z.infer<typeof settingsSearchParamsSchema>;

// Ant Design віддає активовану вкладку звичайним рядком; звуження належить сюди, не JSX.
export function toSettingsTab(value: string): SettingsTab {
  return settingsTabSchema.catch('locations').parse(value);
}
