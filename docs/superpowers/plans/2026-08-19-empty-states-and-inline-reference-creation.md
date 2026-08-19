# Пункт 3 — порожні стани, глухі кути й створення довідникового запису з форми

> **Для агентів-виконавців:** ОБОВ'ЯЗКОВА ПІД-НАВИЧКА: `superpowers:subagent-driven-development` (рекомендовано) або `superpowers:executing-plans`. Кроки позначені `- [ ]` для відстеження. План не має переваги над `CLAUDE.md` і `docs/rules/*`: якщо крок їм суперечить — перемагають правила, а розбіжність фіксується тут явно.

**Мета:** зробити так, щоб жодне поле, жоден список і жодна відмова в наявних екранах не залишали користувача перед дією, яку неможливо виконати, без пояснення й способу її виконати.

**Архітектура:** уся робота — в рендерері; бекенд уже має `references.create` на межі IPC (`accounting:references:create`) і повертає українські повідомлення в `PublicError`. Фіча `references` отримує мутацію створення і власний компонент поля `ReferenceSelect`, який інкапсулює завантаження довідника, порожній стан, створення запису в модалці й негайний вибір створеного значення. Форми майна й документа перестають самі малювати `Select` і переходять на це поле. Списки розрізняють «даних ще немає» і «нічого не знайдено за запитом/фільтрами».

**Стек:** React 19, Ant Design 6, TanStack Query, TanStack Router, React Hook Form + Zod, Vitest + Testing Library.

**Специфікація:** `docs/spec.md` §8.7 і §9; правила зон — `docs/rules/renderer.md`; чек-ліст — `docs/status.md` §5, пункт 3.

## Глобальні обмеження

- Кожен рядок, який бачить користувач, — українською, і живе поруч із фічею, що ним володіє. Глобального файла рядків немає.
- React Hook Form — єдиний рушій форм. `rules`, `Form.List` і валідація Ant Design не використовуються ніколи.
- `api`-сегмент фічі — єдине місце, що торкається `window.accountingApi`. Ключі запитів приватні для фічі; `invalidateQueries()` без ключа заборонено; `retry: false`.
- Жодного оптимістичного оновлення для облікових мутацій.
- Невдале збереження ніколи не скидає введені у форму значення (`reset` на помилці заборонений).
- Порожній необов'язковий текст стає `null` перед перетином IPC, ніколи `''`.
- Мемоізація (`useMemo`, `useCallback`, `React.memo`) — лише за виміряною причиною або заради референційної стабільності, з коментарем-поясненням.
- Ефект — лише синхронізація з чимось поза React. Похідні значення обчислюються в рендері.
- Кожен інтерактивний контрол має доступне ім'я українською; воно ж — те, чим його шукає тест.
- Тести мокають рівно одну межу: `window.accountingApi`. Роутер, `QueryClient`, RHF і власні хуки фічі не мокаються ніколи.
- Кожен тест має коментар `// Catches a production change that …`, що називає регресію, яку тест ловить.
- Гейт `pnpm typecheck && pnpm lint && pnpm test` має бути чистим перед кожним комітом. З Cowork-сесії проганяються лише перші дві ноги (`./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/eslint --ext .ts,.tsx .`); `pnpm test` виконує розробник на своїй машині, і без цього крок не вважається завершеним.

## Межі обсягу — що НЕ входить

Зафіксовано явно, щоб виконавець не розширював пункт:

- **`Drawer` з фільтрами й чіпи застосованих фільтрів — пункт 6** (`docs/rules/renderer.md` §6b, техборг у `docs/status.md` §6). Тут робиться тільки те, чого вимагає §8.7: порожній результат при застосованих фільтрах прямо про це каже й пропонує їх скинути. Розташування самих контролів фільтрів не змінюється.
- **Кнопка дії в порожньому списку** («Створити першу картку») — пункти 4 і 5, бо шляхів створення майна й документа в застосунку ще немає. Тут порожній список отримує речення, а `ui`-компонент — необов'язковий слот дії, який пункти 4–5 заповнять. **Це свідоме відхилення від букви §8.7** («речення й дія»): дія, яку неможливо виконати, гірша за її відсутність. Умова перегляду — поява шляху створення в пункті 4.
- **Місця зберігання, відповідальні особи, типи документів і документ-підстава** як поля з довідника — пункти 4, 5 і 7, разом із формами, що їх уводять. `ReferenceSelect` тут пишеться так, щоб ті пункти лише передали інший `kind` і підпис, без змін усередині.
- **Екран довідників** — пункт 9.
- **`REFERENCE_INACTIVE` для місць і осіб у `sqlite-operation-repository.ts`** — пункт 7.

---

## Структура файлів

| Файл | Відповідальність |
|---|---|
| `docs/rules/renderer.md` (зміна, §3a) | Фіксує правило `ui → api` між фічами |
| `docs/architecture.md` (зміна, §5.1) | Обґрунтування цього правила й поля-довідника |
| `src/features/references/api/reference-api.ts` (зміна) | + `useCreateReference` — мутація створення з націленою інвалідацією |
| `src/features/references/ui/ReferenceSelect.tsx` (створити) | Поле вибору з довідника: завантаження, порожній стан, створення в модалці, вибір створеного |
| `src/features/references/ui/ReferenceSelect.module.css` (створити) | Локальна розкладка порожнього стану дропдауна |
| `src/features/references/index.ts` (зміна) | + `ReferenceSelect` у публічному API фічі |
| `src/features/inventory/model/inventory-save-failure.ts` (створити) | Чиста функція: код відмови → поле форми, яке її виправляє |
| `src/features/inventory/ui/InventoryForm.tsx` (зміна) | Книга обліку через `ReferenceSelect`; відмова показується біля свого поля |
| `src/features/inventory/ui/InventoryTable.tsx` (зміна) | Розрізняє «майна ще немає» і «нічого не знайдено» |
| `src/features/inventory/pages/InventoryPage.tsx` (зміна) | Передає таблиці, чи застосовано пошук |
| `src/features/documents/model/document-save-failure.ts` (створити) | Те саме для документа |
| `src/features/documents/ui/DocumentForm.tsx` (зміна) | Журнал реєстрації через `ReferenceSelect`; відмова біля свого поля |
| `src/features/documents/ui/DocumentTable.tsx` (зміна) | Три порожні стани: немає даних / не знайдено / не знайдено за фільтрами |
| `src/features/documents/pages/DocumentsPage.tsx` (зміна) | Передає таблиці стан пошуку й фільтрів і спосіб їх скинути |
| `src/features/documents/model/useDocumentSearch.ts` (зміна) | + `hasAppliedFilters`, `clearFilters` |
| `tests/renderer/reference-api.test.tsx` (зміна) | Мутація створення й інвалідація |
| `tests/renderer/reference-select.test.tsx` (створити) | Поведінка поля: порожньо, створення, помилка, неактивні |
| `tests/unit/inventory-save-failure.test.ts` (створити) | Відображення кодів на поля |
| `tests/unit/document-save-failure.test.ts` (створити) | Те саме |
| `tests/renderer/inventory-page.test.tsx` (зміна) | Порожні стани списку майна |
| `tests/renderer/documents-page.test.tsx` (зміна) | Три порожні стани списку документів + скидання фільтрів |
| `tests/renderer/document-card-page.test.tsx` (зміна) | Журнал реєстрації як `ReferenceSelect`, відмова біля поля |

---

## Task 1: Зафіксувати правило `ui → api` між фічами

Техборг із `docs/status.md` §6 прив'язаний саме до цього пункту й блокує декомпозицію `DocumentCardPage`. Рішення ухвалене: **частина в `ui/` може викликати публічний хук іншої фічі, коли той віддає конфігурацію, спільну для всього застосунку (довідники, типи документів)**. Довідник — не доменне значення цього екрана, а ambient-можливість у сенсі `docs/rules/renderer.md` §2, тож він приходить хуком, а не пропсом. Доменні значення цього екрана — і далі пропсами.

**Файли:**
- Змінити: `docs/rules/renderer.md` (§3a, блок після діаграми розкладки)
- Змінити: `docs/architecture.md` (§5.1, новий підрозділ після «Довідники книг обліку й журналів реєстрації»)

- [ ] **Крок 1: Дописати правило в `docs/rules/renderer.md` §3a**

Після абзацу «Create only the segments a feature actually needs. Dependencies run …» додати:

```markdown
`ui` не читає стан маршруту й не володіє транспортом свого екрана, але **може викликати публічний хук іншої фічі, коли той віддає конфігурацію, спільну для всього застосунку** — довідники, типи документів. Така конфігурація не є доменним значенням цього екрана: вона однакова скрізь, тож приходить хуком (§2, ambient), а не пропсом, який довелося б протягувати крізь сторінку, що ним не користується. Доменні значення цього екрана — ідентифікатор сутності, DTO для показу, обробник збереження — і далі приходять пропсами.

Наслідок для публічного API: фіча, що володіє конфігурацією, експортує з `index.ts` не лише хук, а й **поле, яке цю конфігурацію редагує**, коли таке поле в застосунку одне — `ReferenceSelect` у фічі `references`. Це вужче, ніж дублювати поле в кожній фічі-споживачі, і не ширше за наявне правило «плюс те, що інша фіча справді імпортує сьогодні». Сторінки, таблиці й решта частин `ui` з `index.ts` не експортуються.
```

- [ ] **Крок 2: Дописати обґрунтування в `docs/architecture.md` §5.1**

Новим підрозділом після «Довідники книг обліку й журналів реєстрації»:

```markdown
### Поле довідника як частина фічі довідників

Альтернатива — сторінка вантажить довідник і віддає `options` вниз пропсами — тримає `ui` чистим від транспорту, але коштує дорожче, ніж дає. Форма картки майна вибирає книгу; форма документа — журнал; майстер операції (пункт 7) вибиратиме місце, відповідальну особу й документ-підставу одночасно. За варіантом із пропсами кожна така сторінка отримує три-п'ять пропсів-списків плюс стани завантаження й помилки для кожного, і жодна з них цими значеннями не користується — вона їх лише передає. `docs/rules/renderer.md` §2 називає рівно це дефектом: пропс, що існує тільки щоб передати далі те, що контекст уже дає.

Довідник — конфігурація, однакова для всього застосунку, а не значення цього екрана. Тому він приходить хуком, а поле, що його показує й доповнює, живе у фічі, яка ним володіє. Побічний виграш: вимога §8.7 «порожній довідник видно в мить, коли поле з'явилось» реалізована один раз, а не окремо в кожній формі, де її легко забути.
```

- [ ] **Крок 3: Прогнати гейт і закомітити**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
git add docs/rules/renderer.md docs/architecture.md
git commit -m "docs: allow ui to call another feature's configuration hook"
```

---

## Task 2: Мутація створення довідникового запису

**Файли:**
- Змінити: `src/features/references/api/reference-api.ts`
- Змінити: `src/features/references/index.ts`
- Тест: `tests/renderer/reference-api.test.tsx`

**Інтерфейси:**
- Споживає: `window.accountingApi.references.create({ kind, name })` → `Promise<Result<ReferenceDto>>` (уже є на межі IPC).
- Віддає: `useCreateReference(kind: ReferenceKind)` — результат `useMutation<ReferenceDto, Error, string>`; `mutateAsync(name)` повертає створений `ReferenceDto` або кидає `ReferencesRendererError`. Після успіху інвалідує `referenceKeys.list(kind)` і нічого більше.

- [ ] **Крок 1: Написати падючий тест**

Дописати в `tests/renderer/reference-api.test.tsx`, усередині `describe('reference api', …)`:

```tsx
  it('creates a catalog entry and refreshes only its own kind', async () => {
    // Catches a production change that invalidates every reference kind, or none, after a create —
    // the first refetches four catalogs nobody looked at, the second leaves the new book invisible
    // in the field that just created it.
    const created: ReferenceDto = {
      id: 'book-2', name: 'Книга обліку №2', isActive: true,
      createdAt: '2026-08-19T10:00:00.000Z', updatedAt: '2026-08-19T10:00:00.000Z',
    };
    const list = vi.fn(async (request: { kind: string }) =>
      ok(request.kind === 'ACCOUNTING_BOOK' ? [book] : [register]));
    const create = vi.fn(async () => ok(created));
    installReferencesApi({ list, create });
    const { queryClient, Wrapper } = withQueryClient();

    const books = renderHook(() => useReferenceOptions('ACCOUNTING_BOOK'), { wrapper: Wrapper });
    const registers = renderHook(() => useReferenceOptions('DOCUMENT_REGISTER'), { wrapper: Wrapper });
    await waitFor(() => expect(books.result.current.data).toEqual([book]));
    await waitFor(() => expect(registers.result.current.data).toEqual([register]));

    const creation = renderHook(() => useCreateReference('ACCOUNTING_BOOK'), { wrapper: Wrapper });
    await act(async () => { await creation.result.current.mutateAsync('Книга обліку №2'); });

    expect(create).toHaveBeenCalledWith({ kind: 'ACCOUNTING_BOOK', name: 'Книга обліку №2' });
    expect(queryClient.getQueryState(['references', 'list', 'ACCOUNTING_BOOK'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['references', 'list', 'DOCUMENT_REGISTER'])?.isInvalidated).toBe(false);
  });

  it('surfaces the backend refusal for an empty name', async () => {
    // Catches a production change that swallows REFERENCE_NAME_REQUIRED, leaving the modal to
    // close as if a nameless catalog entry had been created.
    installReferencesApi({
      create: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'REFERENCE_NAME_REQUIRED' as const, message: 'Назва довідникового запису є обов’язковою' },
      })),
    });

    const { result } = renderHook(() => useCreateReference('ACCOUNTING_BOOK'), { wrapper: withQueryClient().Wrapper });

    await expect(result.current.mutateAsync('   ')).rejects.toThrow('Назва довідникового запису є обов’язковою');
  });
```

Дописати в шапку файла імпорти: `act` з `@testing-library/react` і `useCreateReference` з `../../src/features/references`.

- [ ] **Крок 2: Прогнати тест і переконатися, що він падає**

```bash
./node_modules/.bin/vitest run tests/renderer/reference-api.test.tsx
```

Очікується: FAIL, `useCreateReference is not exported`.

- [ ] **Крок 3: Реалізувати мутацію**

У `src/features/references/api/reference-api.ts` дописати імпорти `useMutation`, `useQueryClient` з `@tanstack/react-query` і в кінець файла:

```ts
// Створення довідникового запису з форми, що ним користується (§8.7). Інвалідація націлена на
// один вид: п'ять довідників — п'ять незалежних кешів, і створення книги не має причини
// перевантажувати статуси.
export function useCreateReference(kind: ReferenceKind) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string): Promise<ReferenceDto> =>
      invokeReferenceApi(
        () => window.accountingApi.references.create({ kind, name }),
        'Не вдалося створити довідниковий запис',
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) }),
    retry: false,
  });
}
```

- [ ] **Крок 4: Прогнати тест — має пройти**

```bash
./node_modules/.bin/vitest run tests/renderer/reference-api.test.tsx
```

- [ ] **Крок 5: Розширити публічний API фічі**

У `src/features/references/index.ts` замінити рядок експорту на:

```ts
export { useCreateReference, useReferenceOptions } from './api/reference-api';
```

і поправити коментар над ним: фіча віддає хук читання і хук створення, бо §8.7 вимагає створювати запис із форми, а екрана довідників ще немає (пункт 9).

- [ ] **Крок 6: Гейт і коміт**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features/references tests/renderer/reference-api.test.tsx
git commit -m "feat(references): add a create mutation scoped to one catalog kind"
```

---

## Task 3: Компонент `ReferenceSelect`

Єдине поле, яким усі форми вибирають значення з довідника. Володіє: списком, порожнім станом, модалкою створення, вибором створеного значення. Не володіє: станом форми — значення й `onChange` приходять від `Controller`.

**Файли:**
- Створити: `src/features/references/ui/ReferenceSelect.tsx`
- Створити: `src/features/references/ui/ReferenceSelect.module.css`
- Змінити: `src/features/references/index.ts`
- Тест: `tests/renderer/reference-select.test.tsx`

**Інтерфейси:**
- Споживає: `useReferenceOptions(kind)`, `useCreateReference(kind)` з Task 2.
- Віддає:

```ts
type ReferenceSelectProps = {
  readonly kind: ReferenceKind;          // який довідник показувати
  readonly id: string;                   // htmlFor у Form.Item
  readonly label: string;                // доступне ім'я поля, напр. 'Книга обліку'
  readonly createLabel: string;          // напис дії, напр. 'Створити книгу обліку'
  readonly emptyMessage: string;         // напр. 'Книг обліку ще немає'
  readonly value: string;                // '' — нічого не обрано (сентинел форми)
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
};
```

- [ ] **Крок 1: Написати падючі тести**

Створити `tests/renderer/reference-select.test.tsx`:

```tsx
// @vitest-environment jsdom

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReferenceSelect } from '../../src/features/references';
import type { AccountingApi, ReferenceDto, Result } from '../../src/shared/contracts';

const book: ReferenceDto = {
  id: 'book-1', name: 'Книга обліку №1', isActive: true,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

const archivedBook: ReferenceDto = {
  id: 'book-0', name: 'Книга обліку №0', isActive: false,
  createdAt: '2026-08-15T10:00:00.000Z', updatedAt: '2026-08-15T10:00:00.000Z',
};

function ok<Value>(value: Value): Result<Value> {
  return { ok: true, value };
}

function installReferencesApi(references: Partial<AccountingApi['references']>): void {
  Object.defineProperty(window, 'accountingApi', {
    configurable: true,
    value: {
      inventory: {}, operations: {}, operationTypes: {}, documents: {}, documentTypes: {},
      references: { list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn(), ...references },
      data: {},
    } as unknown as AccountingApi,
  });
}

// The field is controlled by React Hook Form in production; this host stands in for that one
// responsibility only, so the test still observes the value the form would receive.
function BookField() {
  const [value, setValue] = useState('');
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ReferenceSelect
        kind="ACCOUNTING_BOOK"
        id="inventory-book-id"
        label="Книга обліку"
        createLabel="Створити книгу обліку"
        emptyMessage="Книг обліку ще немає"
        value={value}
        onChange={setValue}
        onBlur={() => {}}
      />
      <output aria-label="Обрана книга">{value}</output>
    </QueryClientProvider>
  );
}

afterEach(() => { vi.restoreAllMocks(); });

describe('ReferenceSelect', () => {
  it('explains an empty catalog the moment the field appears', async () => {
    // Catches a production change that shows a silent empty dropdown, leaving the user to guess
    // that nothing is wrong with the field and everything is wrong with the catalog (§8.7).
    installReferencesApi({ list: vi.fn(async () => ok([])) });

    render(<BookField />);

    await screen.findByText('Книг обліку ще немає');
    expect(screen.getByRole('button', { name: 'Створити книгу обліку' })).toBeInTheDocument();
  });

  it('creates an entry from the field and selects it immediately', async () => {
    // Catches a production change that creates the entry but leaves the field empty, sending the
    // user back to re-open a dropdown for a value they just typed (§8.7).
    const created: ReferenceDto = { ...book, id: 'book-2', name: 'Книга обліку №2' };
    let catalog: readonly ReferenceDto[] = [];
    installReferencesApi({
      list: vi.fn(async () => ok(catalog)),
      create: vi.fn(async () => { catalog = [created]; return ok(created); }),
    });

    render(<BookField />);
    await screen.findByText('Книг обліку ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити книгу обліку' }));
    await userEvent.type(await screen.findByLabelText('Назва'), 'Книга обліку №2');
    await userEvent.click(screen.getByRole('button', { name: 'Створити' }));

    await waitFor(() => expect(screen.getByLabelText('Обрана книга')).toHaveTextContent('book-2'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the typed name on screen when creation is refused', async () => {
    // Catches a production change that closes the modal on failure, discarding what the user typed
    // — the same defect the specification forbids for forms (§9).
    installReferencesApi({
      list: vi.fn(async () => ok([])),
      create: vi.fn(async () => ({
        ok: false as const,
        error: { code: 'REFERENCE_NAME_REQUIRED' as const, message: 'Назва довідникового запису є обов’язковою' },
      })),
    });

    render(<BookField />);
    await screen.findByText('Книг обліку ще немає');

    await userEvent.click(screen.getByRole('button', { name: 'Створити книгу обліку' }));
    await userEvent.type(await screen.findByLabelText('Назва'), 'Книга');
    await userEvent.click(screen.getByRole('button', { name: 'Створити' }));

    await screen.findByText('Назва довідникового запису є обов’язковою');
    expect(screen.getByLabelText('Назва')).toHaveValue('Книга');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('offers creation next to a non-empty catalog too', async () => {
    // Catches a production change that hides the create action once one entry exists, which would
    // make the second accounting book unreachable from the card that needs it.
    installReferencesApi({ list: vi.fn(async () => ok([book])) });

    render(<BookField />);

    await userEvent.click(await screen.findByLabelText('Книга обліку'));
    expect(await screen.findByRole('button', { name: 'Створити книгу обліку' })).toBeInTheDocument();
    expect(screen.queryByText('Книг обліку ще немає')).not.toBeInTheDocument();
  });

  it('shows a deactivated entry as an unselectable option', async () => {
    // Catches a production change that hides deactivated entries entirely, which would silently
    // blank the field on a card whose saved book was later deactivated.
    installReferencesApi({ list: vi.fn(async () => ok([archivedBook, book])) });

    render(<BookField />);

    await userEvent.click(await screen.findByLabelText('Книга обліку'));
    const deactivated = await screen.findByTitle('Книга обліку №0');
    expect(deactivated).toHaveAttribute('aria-disabled', 'true');
  });

  it('reports a failed catalog load without pretending the catalog is empty', async () => {
    // Catches a production change that renders a load failure as "нічого немає", which would push
    // the user to create a duplicate of an entry that already exists.
    installReferencesApi({ list: vi.fn(async () => Promise.reject(new Error('SQLite must not reach the renderer'))) });

    render(<BookField />);

    await screen.findByText('Не вдалося завантажити довідник');
    expect(screen.queryByText('Книг обліку ще немає')).not.toBeInTheDocument();
  });
});
```

- [ ] **Крок 2: Прогнати й переконатися, що падає**

```bash
./node_modules/.bin/vitest run tests/renderer/reference-select.test.tsx
```

Очікується: FAIL, `ReferenceSelect is not exported`.

- [ ] **Крок 3: Реалізувати компонент**

`src/features/references/ui/ReferenceSelect.module.css`:

```css
.emptyCatalog {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px;
}

.createAction {
  display: flex;
  padding: 4px 8px;
}
```

`src/features/references/ui/ReferenceSelect.tsx`:

```tsx
import { Alert, Button, Divider, Input, Modal, Select, Typography } from 'antd';
import { useState } from 'react';
import type { ReferenceKind } from '../../../shared/schemas';
import { ReferencesRendererError, useCreateReference, useReferenceOptions } from '../api/reference-api';
import styles from './ReferenceSelect.module.css';

type ReferenceSelectProps = {
  readonly kind: ReferenceKind;
  readonly id: string;
  readonly label: string;
  readonly createLabel: string;
  readonly emptyMessage: string;
  // '' means "nothing chosen": the sentinel every form schema in this project already uses before
  // its single transform point turns it into null at the IPC boundary.
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
};

export function ReferenceSelect({
  kind, id, label, createLabel, emptyMessage, value, onChange, onBlur,
}: ReferenceSelectProps) {
  const catalog = useReferenceOptions(kind);
  const creation = useCreateReference(kind);
  const [isCreating, setIsCreating] = useState(false);
  const [enteredName, setEnteredName] = useState('');
  const [creationError, setCreationError] = useState<string | null>(null);

  const entries = catalog.data ?? [];
  const isEmptyCatalog = catalog.isSuccess && entries.length === 0;

  function openCreation(): void {
    setEnteredName('');
    setCreationError(null);
    setIsCreating(true);
  }

  async function submitCreation(): Promise<void> {
    setCreationError(null);
    try {
      const created = await creation.mutateAsync(enteredName);
      onChange(created.id);
      setIsCreating(false);
    } catch (error) {
      // A refusal keeps the modal and the typed name (§9): the user fixes the name in place.
      setCreationError(
        error instanceof ReferencesRendererError ? error.message : 'Не вдалося створити довідниковий запис',
      );
    }
  }

  const createAction = (
    <div className={styles.createAction}>
      <Button type="link" size="small" onClick={openCreation}>{createLabel}</Button>
    </div>
  );

  return (
    <>
      <Select
        id={id}
        aria-label={label}
        allowClear
        placeholder="Не вказано"
        loading={catalog.isLoading}
        disabled={catalog.isError}
        // Ant Design's Select shows its placeholder only for a null/undefined value; a bound ''
        // renders as a real, empty-label selection instead. The form's own '' sentinel is
        // untouched — this mapping is local to the Select's props.
        value={value === '' ? null : value}
        onChange={(next: string | null) => onChange(next ?? '')}
        onBlur={onBlur}
        options={entries.map((entry) => ({
          value: entry.id,
          label: entry.name,
          disabled: !entry.isActive,
        }))}
        popupRender={(menu) => (
          isEmptyCatalog ? (
            <div className={styles.emptyCatalog}>
              <Typography.Text type="secondary">{emptyMessage}</Typography.Text>
              <Button type="link" size="small" onClick={openCreation}>{createLabel}</Button>
            </div>
          ) : (
            <>
              {menu}
              <Divider style={{ margin: '4px 0' }} />
              {createAction}
            </>
          )
        )}
      />
      {/* §8.7: an empty catalog is visible the moment the field appears, not only once the
          dropdown is opened. */}
      {isEmptyCatalog ? (
        <>
          <Typography.Text type="secondary">{emptyMessage}</Typography.Text>
          <Button type="link" size="small" onClick={openCreation}>{createLabel}</Button>
        </>
      ) : null}
      {catalog.isError ? (
        <Typography.Text type="danger">
          {catalog.error?.message ?? 'Не вдалося завантажити довідник'}
        </Typography.Text>
      ) : null}
      <Modal
        open={isCreating}
        title={createLabel}
        okText="Створити"
        cancelText="Скасувати"
        confirmLoading={creation.isPending}
        onOk={submitCreation}
        onCancel={() => setIsCreating(false)}
        destroyOnHidden
      >
        <label htmlFor={`${id}-new-name`}>Назва</label>
        <Input
          id={`${id}-new-name`}
          value={enteredName}
          onChange={(event) => setEnteredName(event.target.value)}
        />
        {creationError ? <Alert type="error" showIcon title={creationError} /> : null}
      </Modal>
    </>
  );
}
```

Примітка виконавцю: `Alert` у цьому проєкті приймає текст пропсом `title` (див. `InventoryForm.tsx`), а не `message`. Ім'я пропса Ant Design для вмісту дропдауна перевір у встановленій версії — у Ant Design 6 це `popupRender`; якщо `tsc` каже інакше, використай те, що каже тип, і не додавай `@ts-expect-error`.

- [ ] **Крок 4: Прогнати тести — мають пройти**

```bash
./node_modules/.bin/vitest run tests/renderer/reference-select.test.tsx
```

- [ ] **Крок 5: Експортувати з фічі**

`src/features/references/index.ts`:

```ts
export { useCreateReference, useReferenceOptions } from './api/reference-api';
export { ReferenceSelect } from './ui/ReferenceSelect';
```

- [ ] **Крок 6: Гейт і коміт**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features/references tests/renderer/reference-select.test.tsx
git commit -m "feat(references): add ReferenceSelect with in-place catalog creation"
```

---

## Task 4: Форма картки майна переходить на `ReferenceSelect`

**Файли:**
- Змінити: `src/features/inventory/ui/InventoryForm.tsx:88-121` (блок `Form.Item` «Книга обліку»)
- Тест: `tests/renderer/inventory-page.test.tsx`

**Інтерфейси:**
- Споживає: `ReferenceSelect` з Task 3.
- Віддає: нічого нового; форма зберігає ту саму `InventoryFormValues`.

- [ ] **Крок 1: Написати падючий тест**

Дописати в `tests/renderer/inventory-page.test.tsx` (у файлі вже є хелпери монтування застосунку з `createMemoryHistory` — використай їх, не пиши нові):

```tsx
  it('offers to create the first accounting book from the inventory card', async () => {
    // Catches a production change that leaves the card's book field silently empty on a fresh
    // database, where no accounting book exists yet (§8.7).
    // (Мокай window.accountingApi так само, як решта тестів у цьому файлі: inventory.getCard
    // повертає картку з bookId: null, references.list — порожній масив для ACCOUNTING_BOOK.)

    // …монтування картки майна за маршрутом '/inventory/inventory-1'…

    await screen.findByText('Книг обліку ще немає');
    expect(screen.getByRole('button', { name: 'Створити книгу обліку' })).toBeInTheDocument();
  });
```

Виконавцю: розкрий коментарі в справжній код за зразком наявних тестів цього файла — вони вже показують і форму мокання `window.accountingApi`, і монтування з історією.

- [ ] **Крок 2: Прогнати й переконатися, що падає**

```bash
./node_modules/.bin/vitest run tests/renderer/inventory-page.test.tsx
```

- [ ] **Крок 3: Замінити `Select` на `ReferenceSelect`**

У `InventoryForm.tsx` прибрати `const books = useReferenceOptions('ACCOUNTING_BOOK');`, прибрати `Select` і `Typography` з імпортів Ant Design, якщо вони більше ніде не потрібні, замінити імпорт `useReferenceOptions` на `ReferenceSelect` і замінити весь блок поля на:

```tsx
      <Form.Item label="Книга обліку" htmlFor="inventory-book-id">
        <Controller
          control={control}
          name="bookId"
          render={({ field }) => (
            <ReferenceSelect
              kind="ACCOUNTING_BOOK"
              id="inventory-book-id"
              label="Книга обліку"
              createLabel="Створити книгу обліку"
              emptyMessage="Книг обліку ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
```

- [ ] **Крок 4: Прогнати тести — мають пройти**

```bash
./node_modules/.bin/vitest run tests/renderer/inventory-page.test.tsx
```

- [ ] **Крок 5: Гейт і коміт**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features/inventory tests/renderer/inventory-page.test.tsx
git commit -m "feat(inventory): create an accounting book without leaving the card"
```

---

## Task 5: Форма документа переходить на `ReferenceSelect`

**Файли:**
- Змінити: `src/features/documents/ui/DocumentForm.tsx:106-134` (блок `Form.Item` «Журнал реєстрації»)
- Тест: `tests/renderer/document-card-page.test.tsx`

- [ ] **Крок 1: Написати падючий тест**

Дописати в `tests/renderer/document-card-page.test.tsx`, за зразком наявних тестів файла:

```tsx
  it('offers to create the first document register from the document card', async () => {
    // Catches a production change that leaves the register field silently empty on a fresh
    // database, where no registration journal exists yet (§8.7).
    // (references.list повертає [] для DOCUMENT_REGISTER; решта моків — як у сусідніх тестах.)

    await screen.findByText('Журналів реєстрації ще немає');
    expect(screen.getByRole('button', { name: 'Створити журнал реєстрації' })).toBeInTheDocument();
  });
```

- [ ] **Крок 2: Прогнати й переконатися, що падає**

```bash
./node_modules/.bin/vitest run tests/renderer/document-card-page.test.tsx
```

- [ ] **Крок 3: Замінити `Select` на `ReferenceSelect`**

Прибрати `const registers = useReferenceOptions('DOCUMENT_REGISTER');` і відповідний імпорт; замінити блок поля на:

```tsx
      <Form.Item
        label="Журнал реєстрації"
        htmlFor="document-register-id"
        validateStatus={errors.registerId ? 'error' : ''}
        help={errors.registerId?.message}
      >
        <Controller
          control={control}
          name="registerId"
          render={({ field }) => (
            <ReferenceSelect
              kind="DOCUMENT_REGISTER"
              id="document-register-id"
              label="Журнал реєстрації"
              createLabel="Створити журнал реєстрації"
              emptyMessage="Журналів реєстрації ще немає"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </Form.Item>
```

`Select` у цьому файлі лишається — його ще використовує поле «Тип документа».

- [ ] **Крок 4: Прогнати тести — мають пройти**

```bash
./node_modules/.bin/vitest run tests/renderer/document-card-page.test.tsx
```

- [ ] **Крок 5: Гейт і коміт**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features/documents tests/renderer/document-card-page.test.tsx
git commit -m "feat(documents): create a registration journal without leaving the card"
```

---

## Task 6: Відмова називає місце виправлення

§9: «Відмова називає не лише причину, а й місце виправлення». Бекенд уже повертає українську причину; рендерер має показати її біля поля, яке цю причину виправляє, а не лише загальним `Alert` унизу форми. Правило — чиста функція в `model`, тестована без рендеру.

**Файли:**
- Створити: `src/features/inventory/model/inventory-save-failure.ts`
- Створити: `src/features/documents/model/document-save-failure.ts`
- Змінити: `src/features/inventory/ui/InventoryForm.tsx`, `src/features/documents/ui/DocumentForm.tsx`
- Тест: `tests/unit/inventory-save-failure.test.ts`, `tests/unit/document-save-failure.test.ts`

**Інтерфейси:**
- Віддає: `inventorySaveFailureField(code: string): keyof InventoryFormInput | null` і `documentSaveFailureField(code: string): keyof DocumentFormInput | null`. `null` означає «поле невідоме — показати загальним алертом».
- Споживає: `PublicError['code']`, який форма вже має в `InventoryRendererError.publicError` / `DocumentsRendererError.publicError`.

- [ ] **Крок 1: Написати падючі тести**

`tests/unit/inventory-save-failure.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { inventorySaveFailureField } from '../../src/features/inventory/model/inventory-save-failure';

describe('inventorySaveFailureField', () => {
  it('points a duplicate inventory number at the field that carries it', () => {
    // Catches a production change that reports a number conflict as a footer alert, leaving the
    // user to guess which of six fields to change (§9).
    expect(inventorySaveFailureField('ACTIVE_INVENTORY_NUMBER_EXISTS')).toBe('inventoryNumber');
  });

  it('points an invalid price at the price field', () => {
    // Catches a production change that drops INVENTORY_PRICE_INVALID from the mapping when the
    // backend adds a neighbouring code.
    expect(inventorySaveFailureField('INVENTORY_PRICE_INVALID')).toBe('unitPrice');
  });

  it('points a deactivated catalog entry at the book field', () => {
    // Catches a production change that leaves REFERENCE_INACTIVE unplaced, which is the one
    // failure a user cannot diagnose from the message alone — two catalogs could be meant.
    expect(inventorySaveFailureField('REFERENCE_INACTIVE')).toBe('bookId');
  });

  it('leaves an unknown code to the general alert', () => {
    // Catches a production change that guesses a field for a storage failure, attaching a
    // technical message to an innocent input.
    expect(inventorySaveFailureField('STORAGE_FAILURE')).toBeNull();
  });
});
```

`tests/unit/document-save-failure.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { documentSaveFailureField } from '../../src/features/documents/model/document-save-failure';

describe('documentSaveFailureField', () => {
  it('points a missing number at the number field', () => {
    // Catches a production change that reports a type-required field as a footer alert (§9).
    expect(documentSaveFailureField('DOCUMENT_NUMBER_REQUIRED')).toBe('number');
  });

  it('points an invalid document date at the date field', () => {
    // Catches a production change that confuses the document date with the registration date.
    expect(documentSaveFailureField('DOCUMENT_DATE_INVALID')).toBe('documentDate');
  });

  it('points an invalid registration date at the registration date field', () => {
    // Catches the same confusion in the other direction.
    expect(documentSaveFailureField('DOCUMENT_REGISTRATION_DATE_INVALID')).toBe('registeredOn');
  });

  it('points a deactivated catalog entry at the register field', () => {
    // Catches a production change that leaves REFERENCE_INACTIVE unplaced on the document form.
    expect(documentSaveFailureField('REFERENCE_INACTIVE')).toBe('registerId');
  });

  it('leaves an unknown code to the general alert', () => {
    // Catches a production change that guesses a field for a storage failure.
    expect(documentSaveFailureField('STORAGE_FAILURE')).toBeNull();
  });
});
```

- [ ] **Крок 2: Прогнати й переконатися, що падають**

```bash
./node_modules/.bin/vitest run tests/unit/inventory-save-failure.test.ts tests/unit/document-save-failure.test.ts
```

- [ ] **Крок 3: Реалізувати відображення**

`src/features/inventory/model/inventory-save-failure.ts`:

```ts
import type { InventoryFormInput } from './inventory-form-schema';

// Which field fixes which refusal (§9). The card's only catalog field is the accounting book, so
// REFERENCE_INACTIVE is unambiguous here; when the card gains a second catalog field (item 4 of
// the roadmap adds location), this mapping needs the referenceType the error already carries.
const fieldByFailureCode: Readonly<Record<string, keyof InventoryFormInput>> = {
  INVENTORY_NUMBER_REQUIRED: 'inventoryNumber',
  ACTIVE_INVENTORY_NUMBER_EXISTS: 'inventoryNumber',
  INVENTORY_NAME_REQUIRED: 'name',
  INVENTORY_UNIT_REQUIRED: 'unit',
  INVENTORY_PRICE_INVALID: 'unitPrice',
  REFERENCE_INACTIVE: 'bookId',
  REFERENCE_NOT_FOUND: 'bookId',
};

export function inventorySaveFailureField(code: string): keyof InventoryFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
```

`src/features/documents/model/document-save-failure.ts`:

```ts
import type { DocumentFormInput } from './document-form-schema';

// Which field fixes which refusal (§9). The requisites form owns one catalog field — the
// registration journal — so REFERENCE_INACTIVE is unambiguous here.
const fieldByFailureCode: Readonly<Record<string, keyof DocumentFormInput>> = {
  DOCUMENT_NUMBER_REQUIRED: 'number',
  DOCUMENT_DATE_REQUIRED: 'documentDate',
  DOCUMENT_DATE_INVALID: 'documentDate',
  DOCUMENT_REGISTER_REQUIRED: 'registerId',
  DOCUMENT_REGISTER_ENTRY_REQUIRED: 'registerEntryNumber',
  DOCUMENT_REGISTRATION_DATE_INVALID: 'registeredOn',
  REFERENCE_INACTIVE: 'registerId',
  REFERENCE_NOT_FOUND: 'registerId',
};

export function documentSaveFailureField(code: string): keyof DocumentFormInput | null {
  return fieldByFailureCode[code] ?? null;
}
```

- [ ] **Крок 4: Прогнати юніт-тести — мають пройти**

```bash
./node_modules/.bin/vitest run tests/unit/inventory-save-failure.test.ts tests/unit/document-save-failure.test.ts
```

- [ ] **Крок 5: Під'єднати до форм**

Обидві форми вже приймають `saveError: string | null`. Розшир пропс до типізованої відмови, щоб форма знала код, а не лише текст. У `InventoryForm.tsx` і `DocumentForm.tsx`:

```tsx
type SaveFailure = { readonly code: string; readonly message: string };
```

замінити `readonly saveError: string | null;` на `readonly saveFailure: SaveFailure | null;`, і в місці, де формується цей пропс (сторінка картки), передавати `error instanceof InventoryRendererError ? error.publicError : { code: 'INTERNAL_ERROR', message: 'Не вдалося зберегти зміни' }`.

Далі в кожній формі обчислити в рендері (без стану, без ефекту):

```tsx
  const failedField = saveFailure ? inventorySaveFailureField(saveFailure.code) : null;
```

і в кожному `Form.Item` додати до вже наявних `validateStatus` / `help` ще й відмову збереження, наприклад для інвентарного номера:

```tsx
        validateStatus={errors.inventoryNumber || failedField === 'inventoryNumber' ? 'error' : ''}
        help={errors.inventoryNumber?.message ?? (failedField === 'inventoryNumber' ? saveFailure?.message : undefined)}
```

Загальний `Alert` унизу лишається, але показується лише коли `failedField === null` — інакше те саме повідомлення стоїть у двох місцях.

- [ ] **Крок 6: Прогнати весь набір і закомітити**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features tests/unit
git commit -m "feat: a save refusal names the field that fixes it"
```

---

## Task 7: Порожній список каже, чому він порожній

**Файли:**
- Змінити: `src/features/inventory/ui/InventoryTable.tsx`, `src/features/inventory/pages/InventoryPage.tsx`
- Змінити: `src/features/documents/ui/DocumentTable.tsx`, `src/features/documents/pages/DocumentsPage.tsx`, `src/features/documents/model/useDocumentSearch.ts`
- Тест: `tests/renderer/inventory-page.test.tsx`, `tests/renderer/documents-page.test.tsx`

**Інтерфейси:**
- `InventoryTable` отримує `readonly hasQuery: boolean` і `readonly emptyAction?: ReactNode`.
- `DocumentTable` отримує `readonly hasQuery: boolean`, `readonly hasAppliedFilters: boolean`, `readonly onClearFilters: () => void`, `readonly emptyAction?: ReactNode`.
- `useDocumentSearch` додатково повертає `hasAppliedFilters: boolean` і `clearFilters(): void`.

- [ ] **Крок 1: Написати падючі тести**

Дописати в `tests/renderer/documents-page.test.tsx`:

```tsx
  it('distinguishes an empty database from an empty search result', async () => {
    // Catches a production change that shows "Документи не знайдено" on a fresh database, telling
    // a user who searched for nothing that their search failed (§8.7).
    // (documents.search повертає { items: [], total: 0 }; query порожній, фільтрів немає.)

    await screen.findByText('Документів ще немає');
    expect(screen.queryByText('Документи не знайдено')).not.toBeInTheDocument();
  });

  it('explains an empty result caused by filters and offers to clear them', async () => {
    // Catches a production change that shows the same "нічого не знайдено" for a filtered and an
    // unfiltered empty result, making "why is this list empty" unanswerable on screen (§8.7).
    // (Монтуй за маршрутом '/documents?statusId=status-1'; documents.search повертає порожньо.)

    await screen.findByText('За застосованими фільтрами документів немає');
    await userEvent.click(screen.getByRole('button', { name: 'Скинути фільтри' }));

    await waitFor(() => expect(window.location.hash).not.toContain('statusId'));
  });
```

Дописати в `tests/renderer/inventory-page.test.tsx`:

```tsx
  it('distinguishes an empty database from an empty search result', async () => {
    // Catches a production change that greets a first-run user with "Майно не знайдено" (§8.7).
    // (inventory.search повертає { items: [], total: 0 } при порожньому пошуку.)

    await screen.findByText('Майна ще немає');
    expect(screen.queryByText('Майно не знайдено')).not.toBeInTheDocument();
  });
```

- [ ] **Крок 2: Прогнати й переконатися, що падають**

```bash
./node_modules/.bin/vitest run tests/renderer/inventory-page.test.tsx tests/renderer/documents-page.test.tsx
```

- [ ] **Крок 3: Реалізувати порожні стани**

У `InventoryTable.tsx` додати пропси й замінити `locale`:

```tsx
      locale={{
        emptyText: (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={hasQuery ? 'Майно не знайдено' : 'Майна ще немає'}
          >
            {/* Дію створення додає пункт 4: до нього кнопка вела б у нікуди. */}
            {emptyAction ?? null}
          </Empty>
        ),
      }}
```

У `DocumentTable.tsx` — те саме з трьома станами:

```tsx
      locale={{
        emptyText: (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyDescription}>
            {hasAppliedFilters ? (
              <Button onClick={onClearFilters}>Скинути фільтри</Button>
            ) : (emptyAction ?? null)}
          </Empty>
        ),
      }}
```

де над компонентом:

```tsx
  // Три різні причини порожньої таблиці — три різні речення (§8.7). Обчислюється в рендері:
  // це похідне від пропсів значення, не стан.
  const emptyDescription = hasAppliedFilters
    ? 'За застосованими фільтрами документів немає'
    : hasQuery
      ? 'Документи не знайдено'
      : 'Документів ще немає';
```

У `useDocumentSearch.ts` додати до повернення:

```ts
    hasAppliedFilters: Boolean(documentTypeId || statusId || registerId || dateFrom || dateTo || completion),
    clearFilters: () => navigate({
      search: (current) => ({
        ...current,
        documentTypeId: undefined,
        statusId: undefined,
        registerId: undefined,
        dateFrom: undefined,
        dateTo: undefined,
        completion: undefined,
        page: 1,
      }),
    }),
```

Сторінки передають `hasQuery={query !== ''}` (для майна — з `useInventorySearch`; якщо хук ще не віддає застосований `query` окремо від `enteredQuery`, додай його: таблиця має знати застосований до запиту рядок, а не той, що зараз набирається) і, для документів, `hasAppliedFilters` та `onClearFilters`.

- [ ] **Крок 4: Прогнати тести — мають пройти**

```bash
./node_modules/.bin/vitest run tests/renderer/inventory-page.test.tsx tests/renderer/documents-page.test.tsx
```

- [ ] **Крок 5: Гейт і коміт**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx . && ./node_modules/.bin/vitest run
git add src/features tests/renderer
git commit -m "feat: an empty list says why it is empty"
```

---

## Task 8: Огляд перед закриттям пункту, документи, видалення плану

- [ ] **Крок 1: Пройти ручний огляд `CLAUDE.md` «Before marking a step complete»**

Усі 14 питань. Особлива увага до 11–13: `ReferenceSelect` не має перетворитись на god-компонент, а `emptyAction` не має лишитись пропсом, якого ніхто не передає, якщо жодна сторінка його не використовує — тоді його треба прибрати й повернути в пункті 4.

- [ ] **Крок 2: Перевірити, що навігація не ховає розділів**

§8.7: «розділи, недоступні через порожні дані, лишаються видимими й пояснюють свій стан». Переконатися, що `ApplicationShell` не приховує пунктів меню за наявністю даних, і додати тест у `tests/renderer/application-shell.test.tsx`, лише якщо там такої перевірки ще немає.

- [ ] **Крок 3: Оновити `docs/spec.md`, якщо щось уточнилося**

Змінювати лише те, що справді уточнилося під час виконання; спека не веде історії й не описує реалізацію.

- [ ] **Крок 4: Оновити `docs/status.md`**

- позначити пункт 3 як `[x]` з коротким описом зробленого й посиланням на обґрунтування в `docs/architecture.md`;
- у §3 «Рендерер» оновити рядки списків майна й документів;
- у §6 «Техборг» **зняти** запис про `ui → api` (розв'язаний у Task 1) і додати запис про `emptyAction`, якщо він лишився без викликача, з прив'язкою до пункту 4;
- оновити дату звірки й §4 «Критерії приймання» (§15: 3).

- [ ] **Крок 5: Видалити план**

```bash
git rm docs/superpowers/plans/2026-08-19-empty-states-and-inline-reference-creation.md
```

- [ ] **Крок 6: Повний гейт на машині розробника й коміт**

```bash
pnpm typecheck && pnpm lint && pnpm test
git add docs
git commit -m "docs: record item 3 done, delete executed plan"
```

---

## Самоперевірка плану проти спеки

| Вимога §8.7 / §9 | Де закрита |
|---|---|
| Порожній довідник видно в мить появи поля; запис створюється не виходячи з форми; створений одразу обраний | Task 3, кроки 1 і 3; Task 4, Task 5 |
| Порожній список — речення, а не порожня таблиця | Task 7 |
| Порожній результат при фільтрах прямо це каже й пропонує скинути | Task 7 |
| Розділи не зникають із меню через порожні дані | Task 8, крок 2 |
| Відмова називає причину **і місце виправлення** | Task 6 |
| Невдале збереження не скидає введених значень | Глобальні обмеження; Task 3, крок 3 (модалка) — тест «keeps the typed name on screen» |
| «Дія» в порожньому списку | Свідомо відкладено до пунктів 4–5, умова перегляду записана в «Межі обсягу» |
| Місця, особи, типи документів, документ-підстава як поля з довідника | Відкладено до пунктів 4, 5, 7; `ReferenceSelect` написаний так, щоб вони лише передали інший `kind` |
