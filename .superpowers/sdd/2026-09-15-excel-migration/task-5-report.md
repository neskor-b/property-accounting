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

## Fix round 1

### Зміни

- Додано regression-тест екранування `\\`, `|`, CR/LF у назві підрозділу.
- Додано permutation-тест байт-детермінованого звіту: нотатки сортуються за рядком/стабільними tie-breaker-ами, unmatched-позиції — за українським текстовим ключем і кількістю, підсумки — за підрозділом і числовими tie-breaker-ами; вхідні масиви не мутуються.
- Додано всі шість видів `ReconcileNote`, unmatched-позиції з count і перевірку, що жодна деталь не втрачена.
- Підрахунок генерованих карток обмежено точним префіксом `GEN-INV-`; `GEN-INVOICE-1` не рахується.
- Назви підрозділів у Markdown-таблиці екрануються для backslash, pipe та перенесень рядка.

### TDD RED/GREEN

RED:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
18 tests | 2 failed: escaping table cell; permuted input output differs
```

GREEN:

```text
pnpm vitest run tests/unit/excel-migration-reconcile.test.ts
Test Files  1 passed (1)
Tests       18 passed (18)
```

### Повний gate

```text
pnpm typecheck && pnpm lint && pnpm test
typecheck — успішно
lint — успішно
Test Files  40 passed (40)
Tests       510 passed (510)
```

`git diff --check` — успішно.

### Self-review / concerns

Перевірено відсутність мутації вхідних масивів через копії перед сортуванням, повне покриття шести kind і unmatched-записів, безпечний Markdown table-cell output та точний префікс GEN-INV-. Concerns: немає.
