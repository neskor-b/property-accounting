import { z } from 'zod';

// Вісім розділів §8.5 у порядку спеки: два конструктори типів, потім шість довідників. Типова
// вкладка — `operation-types`, перший розділ переліку §8.5. Екран уже має обидві вкладки-
// конструктори, `operation-types` і `document-types`, кожну з власною панеллю.
export const settingsTabSchema = z.enum([
  'operation-types',
  'document-types',
  'locations',
  'persons',
  'statuses',
  'books',
  'categories',
  'registers',
]);

export type SettingsTab = z.infer<typeof settingsTabSchema>;

// `.default` лишає `search` необов'язковим для викликачів: посилання на екран налаштувань
// не мусить називати вкладку.
// `query` — пошук за назвою в активній вкладці; живе в маршруті, щоб повернення стрілкою
// історії з картки особи чи типу документа відновлювало перелік таким, яким його лишили.
export const settingsSearchParamsSchema = z.object({
  tab: settingsTabSchema.catch('operation-types').default('operation-types'),
  query: z.string().catch('').default(''),
});

export type SettingsSearchParams = z.infer<typeof settingsSearchParamsSchema>;

// Ant Design віддає активовану вкладку звичайним рядком; звуження належить сюди, не JSX.
export function toSettingsTab(value: string): SettingsTab {
  return settingsTabSchema.catch('operation-types').parse(value);
}
