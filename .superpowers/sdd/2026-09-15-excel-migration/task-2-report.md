# Звіт Task 2: Розбір робочої книги

## Реалізація

Додано чистий парсер матриць Excel із типом `WorkbookRow`: розбір книги/аркуша, нормалізація одиниць і ПІП, конвертація гривень у копійки та кількостей у тисячні, розпізнавання секцій/заголовків і пропуск підсумкових/порожніх рядків. Порожня або нечислова кількість повертається як `null`.

## Змінені файли

- `tools/excel-migration/parse-workbook.ts`
- `tests/unit/excel-migration-parse.test.ts`

## TDD-докази

- RED: `pnpm vitest run tests/unit/excel-migration-parse.test.ts` — FAIL під час збору: `Cannot find module '../../tools/excel-migration/parse-workbook'`; `Test Files 1 failed`, `Tests no tests`.
- GREEN: `pnpm vitest run tests/unit/excel-migration-parse.test.ts` — PASS: `Test Files 1 passed`, `Tests 15 passed`.

## Перевірка

- Повний gate: `pnpm typecheck && pnpm lint && pnpm test` — exit 0; `38` test files і `455` tests passed.
- Self-review: `git diff --check` без помилок; реалізація відповідає brief, не імпортує Electron/composition root і зберігає integer conversions.

## Concerns

Немає.

## Fix round 1: точне масштабування

### Зміни

Замінив floating-point множення в `toMinor` і `toMilli` на точний розбір десяткового представлення числа та масштабування через `BigInt`. Функції тепер відхиляють нечислові/нескінченні значення, зайву дробову точність (понад 2 знаки для грошей або 3 для кількості) та результати поза `Number.MAX_SAFE_INTEGER`. Додано 3 boundary-тести з ручними очікуваннями.

### TDD-докази

- RED: `pnpm vitest run tests/unit/excel-migration-parse.test.ts` — `2 failed`, boundary cases не викидали помилок (`expected [Function] to throw an error`), `16 passed`.
- GREEN: `pnpm vitest run tests/unit/excel-migration-parse.test.ts` — `Test Files 1 passed`, `Tests 18 passed`.

### Повний gate

`pnpm typecheck && pnpm lint && pnpm test` — exit 0, без lint warnings; `38` test files і `458` tests passed.

### Self-review

Перевірено diff і `git diff --check`; конвертація не виконує floating-point множення/округлення, а всі збережені scaled values лишаються safe integers. Інші незв'язані зміни worktree не зачіпались.
