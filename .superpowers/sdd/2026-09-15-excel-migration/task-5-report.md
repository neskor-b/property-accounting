# Звіт виконання Task 5: Звіт розбіжностей

## Реалізація

- Додано `tools/excel-migration/report.ts` з `SectionTotal` і `renderMigrationReport`.
- Звіт має українські заголовки, стабільний порядок груп розбіжностей, рядки джерела, unmatched-позиції, підсумок карток/GEN-INV і звірку за підрозділами.
- Порожній набір розбіжностей явно рендерить `Розбіжностей не знайдено.`.
- Форматування гривні виконується через `BigInt` та цілочисельне групування: без ділення мінорних одиниць у `number`, рівно дві цифри копійок, український пробіл групування та кома.
- Додано focused-тести для групування, порожнього звіту та копійок/великого цілого значення.

## TDD докази

RED:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
Error: Cannot find module '../../tools/excel-migration/report'
```

GREEN:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
Test Files  1 passed (1)
Tests       16 passed (16)
```

## Повний gate

Еквівалент команди `pnpm typecheck && pnpm lint && pnpm test` виконано послідовно:

- `pnpm typecheck` — успішно (`tsc --noEmit`).
- `pnpm lint` — успішно (`eslint --ext .ts,.tsx .`).
- `pnpm test` — успішно: 40 файлів, 508 тестів.
- `git diff --check` — успішно.

## Self-review

- Перевірено, що кожен непорожній вид `ReconcileNote` має заголовок і рядки, а unmatched-рядки не губляться.
- Генеровані картки рахуються детерміновано за входом; порядок секцій і груп детермінований.
- Перевірено відсутність float-шляху форматування грошей тестом на копійки та `9007199254740991` мінорних одиниць.

## Concerns

Немає. Реалізація не виконує файлового I/O або роботи з БД.
