# Task 2 — таблиці позначок

## Результат

Додано `document_tags` і `operation_tags` до baseline-схеми та до backward-compatible шляху відкриття бази зі штампом `SCHEMA_STAMP = 2`. Штамп не змінено.

Обидві таблиці мають реальні зовнішні ключі з `ON DELETE CASCADE`, первинний ключ `(owner_id, sort_order)` та case-folded унікальність `(owner_id, label_folded)`.

## RED → GREEN

- RED: `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts` — 2 з 3 тестів падали: таблиці були відсутні (`expected ['document_tags', 'operation_tags'], received []`; `no such table: document_tags`).
- GREEN: після реалізації — 4/4 тести проходять, включно з перевіркою повторного створення таблиць у вже проштампованій базі.

## Перевірки

- `./node_modules/.bin/vitest run tests/integration/record-tags.test.ts` — PASS (4 tests).
- `./node_modules/.bin/vitest run tests/integration/database-schema.test.ts` — PASS (32 tests).
- `pnpm typecheck` — PASS.
- `pnpm lint` — PASS, 2 відомі baseline warnings без змін у цьому завданні.
- `pnpm test` — PASS (35 files, 405 tests).
- `git diff --check` — PASS.

## Файли

- `src/infrastructure/database/create-schema.ts` — таблиці та same-stamp compatibility path.
- `tests/integration/record-tags.test.ts` — schema stamp, наявність таблиць, folded uniqueness, compatibility.
- `tests/integration/database-schema.test.ts` — оновлено очікуваний перелік baseline-таблиць.

## Самоперевірка та застереження

Переглянуто diff; зміни обмежені схемою та відповідними інтеграційними перевірками. Репозиторії, use cases і stamp/version logic не змінювалися. Відомі lint warnings: невикористаний `Flex` у `InventoryDetailsFields.tsx` і non-null assertion в `operation-api.ts`; вони існували до цього завдання.
