# Task 7 — Наповнення бази

## Статус

Реалізовано наповнення свіжої схеми через наявні application use cases. Прямого DDL, SQL для залишків, запечатування backup, перевірки контейнера або CLI I/O в цій задачі немає.

## Реалізація

- Додано `BuildInput` з обов'язковою `personLocations`, `BuildOutcome`, `ReportPlacement`, `buildDatabase` та `generateReportNumber`.
- Довідники створюються до карток у порядку: місця (включно з `Медичний пункт`), особи, книги обліку.
- Основні картки створюються один раз; `card.tags` додаються до назви як ` [<tag>]`, зокрема без змін зберігається український текст зіпсованого номера.
- Основні розміщення групуються за парою місце/особа. Повторні рядки тієї самої картки в одного тримача агрегуються через `BigInt`, а небезпечна сума відхиляється до створення операції.
- Рядки без кількості не потрапляють до руху, але картка лишається з нульовим залишком; `skippedRows` повертається у стабільному порядку за номером рядка.
- Для кожного distinct основного тримача створюється одна проведена операція `Початковий залишок` без документа.
- Свіжі позиції рапорту отримують унікальні послідовні `GEN-INV-…` після найбільшого згенерованого номера основних карток. Для кожної створюється стабільний collision-free внутрішній ключ у `cardIds`.
- Кількість рапорту перетворюється тільки через точний `toMilli`; помилки отримують український orchestration context.
- Для кожної особи рапорту створюється одна операція `Надходження ззовні`. Відомій особі призначається секція з `personLocations`, відсутній — `Медичний пункт`.
- Усі report receipt operations посилаються на один підписаний фінальний документ `Рапорт` зі статусом `Виконано`.
- `alreadyPlaced` зіставляється тільки через три явні prefix identity rules. Рівно одна основна картка оновлюється на книгу `№ 5` і виділений аркуш; нова картка, документ рапорту та report movement не створюються. Нуль або кілька кандидатів дають чітку українську помилку. Окремо перевірено виправлення RESCUE SHEET з `68/2` на `70/2`.
- Генератор номера рапорту видає рівно чотири цифри та `/2026` для `[0, 1)` і відхиляє нескінченні/позадіапазонні значення українською помилкою.

## Файли

- `tools/excel-migration/build-database.ts` — новий orchestration module Task 7.
- `tests/integration/excel-migration-build.test.ts` — 20 нових test cases/rows у parameterized suites; разом файл має 27 тестів.
- `.superpowers/sdd/2026-09-15-excel-migration/task-7-report.md` — цей звіт.

## TDD evidence

### RED

Команда:

```bash
pnpm vitest run tests/integration/excel-migration-build.test.ts
```

Результат: exit 1 до створення production module.

```text
FAIL  tests/integration/excel-migration-build.test.ts
Error: Cannot find module '../../tools/excel-migration/build-database'
Test Files  1 failed (1)
Tests  no tests
```

### GREEN

Команда:

```bash
pnpm vitest run tests/integration/excel-migration-build.test.ts
```

Результат після мінімальної реалізації, а також повторно після refactor/self-review:

```text
✓ tests/integration/excel-migration-build.test.ts (27 tests)
Test Files  1 passed (1)
Tests  27 passed (27)
```

Покриті правила: tag-to-name; одна картка у двох тримачів; пропущена кількість; duplicate holder-line aggregation; safe aggregate overflow; exact report quantity; підписаний final `Рапорт`; одна receipt operation для двох позицій однієї особи; known/absent person locations; generated-number continuation; collision-free outcome count; RESCUE correction/no extra movement; zero/multiple already-placed matches; random boundaries та invalid values.

## Full gate

Фінальна свіжа команда після останньої зміни production code:

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Результат: exit 0.

```text
typecheck: tsc --noEmit — clean
lint: eslint --ext .ts,.tsx . — clean
Test Files  41 passed (41)
Tests  537 passed (537)
```

## Self-review

- Перевірено всі binding rulings Task 7 проти коду і тестів.
- Новий module не містить SQLite import, DDL, raw SQL або записів у `balances`; усі mutations проходять через `ManageReferences`, `ManageInventory`, `ManageDocuments` і `PostOperation`.
- Жодного виклику document/operation tag APIs для карток немає.
- Жодного float multiplication для кількості немає; report conversion викликає `toMilli`, aggregation зберігає точність до перевіреного `Number` boundary.
- У проведених операціях немає duplicate inventory item IDs.
- Перевірено deterministic order для generated numbers, report card keys, holder grouping і skipped rows.
- Усі додані orchestration errors українською; під час review виправлено друкарську помилку в повідомленні ambiguity path.
- `git diff --check` чистий.
- Не змінювалися наявні сторонні working-tree зміни: `.gitignore`, активний plan і design spec.

## Concerns

Немає. Task 9 має передати до `BuildInput.personLocations` вже перевірену унікальну мапу особа→секція, як вимагає binding ruling; її побудова не входить до Task 7.
