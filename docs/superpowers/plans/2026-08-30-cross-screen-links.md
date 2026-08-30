# Пункт 8 — наскрізні посилання між екранами

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета.** Кожна згадка майна, документа чи операції на екрані стає переходом на її картку (§8, рішення 30), а проведена операція перестає бути редагованою й видаленою з інтерфейсу.

**Підхід.** Робота лише в рендерері. Жодного нового каналу IPC, жодної зміни контрактів, схем чи бекенду: `LinkedOperationDto.id`, `LinkedOperationLineDto.inventoryItemId` та `InventoryDocumentDto.id` уже приходять у картку — наслідок §8 «дані мусять нести ідентифікатор» виконано пунктами 5–7. Три зміни: прибрати наслідки скасованого правила редагування проведеної операції, дописати відсутні посилання в картці документа, перенести активну вкладку картки документа в маршрут.

**Стек.** React 19, Ant Design 6, TanStack Router (hash history), Zod для search-параметрів, CSS Modules.

**Джерело вимог.** `docs/spec.md` §8 (таблиця переходів і три уточнення), §8.4, §7.2, §7.3, рішення 30; `docs/rules/renderer.md` §1, §3, §3a, §6, §6a, §10; `docs/status.md` §5, пункт 8. Окремого spec-файла цей пункт не має: вимога вже описана в `docs/spec.md`, і план сперечається з нею напряму (`docs/superpowers/plans/README.md`).

## Глобальні обмеження

- Українська для кожного рядка, який бачить користувач; текст живе поряд із фічею, ніколи в глобальному файлі рядків.
- `ui` не читає стан маршруту. `useSearch`, `useParams` і `getRouteApi` — лише в `pages/` і `model/`; перехід на інший екран частина `ui` робить сама через `Link` або `useNavigate`.
- Шлях маршруту пишеться літералом. Ні констант, ні власних типізованих обгорток над роутером.
- Search-параметри валідуються Zod-схемою в `validateSearch`, кожне поле `.catch(x).default(x)`, `z.object` (не `z.strictObject`).
- Перехід між сутностями — `Link`, ніколи `div` з `onClick`; ніколи два контроли на одну ціль в одному рядку.
- Колір і радіус належать темі; власна геометрія — колокейтному CSS-модулю `<Component>.module.css` поряд із компонентом. Жодного селектора на `.ant-*`.
- Тестів рендерера не існує й не з'являється. Перевірка — `typecheck`, `lint`, ручний прохід (`docs/rules/renderer.md` §9).
- Бекенд у цьому плані не змінюється, тому набір backend-тестів має лишитись зеленим без правок.

## Свідоме відхилення від специфікації

`docs/spec.md` §7.2 і §15.14 далі описують редагування проведеної операції з позначкою «редаговано», а §7.3 — її видалення окремою небезпечною дією. Користувач ухвалив протилежне правило: **змінити або видалити можна лише чернетку**.

- **Причина.** Рішення прийнято, але закріплювати його в бізнес-логіці зараз не будемо; спека за рішенням користувача не правиться.
- **Межа.** Лише рендерер. `PostOperation.update`, `PostOperation.deletePosted`, канали `accounting:operations:update` і `accounting:operations:delete-posted`, колонка `edited_at` і backend-тести лишаються недоторканими.
- **Умова перегляду.** Запис у `todo.md` (Задача 3): правило валідується в `PostOperation` і на межі IPC, з тестами. Доти §7.2, §15.14 і код розходяться свідомо.
- `editedAt` не чіпаємо: `sqlite-operation-repository.ts` ставить його лише коли попередній стан був `POSTED`, тож із новим правилом поле просто перестане заповнюватись. Рядок «Редаговано» в картці операції лишається й показує «—».

## Карта файлів

| Файл | Що з ним стається |
| --- | --- |
| `src/features/operations/ui/DeletePostedOperationModal/` | Видаляється: після комміту `14377c4` не має жодного споживача |
| `src/features/operations/model/deletion-consequences.ts` | Видаляється разом із `deletionConsequences` і `BalanceConsequence` |
| `src/features/operations/lib/formatHolderLabel.ts` | Створюється: єдиний уцілілий мешканець того модуля — форматування назви тримача |
| `src/features/operations/ui/OperationTable/OperationTable.tsx` | Імпорт переїжджає на новий модуль |
| `src/features/operations/api/operation-api.ts` | Прибирається невикористаний `useDeletePostedOperationMutation` |
| `src/features/operations/pages/OperationEditPage/OperationEditPage.tsx` | Сторож: проведена операція не отримує форму |
| `todo.md` | Новий розділ про бекендну валідацію правила |
| `src/features/documents/model/document-card-search-params.ts` | Створюється: схема вкладки картки документа |
| `src/features/documents/routes.tsx` | `validateSearch` на маршруті картки |
| `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx` | Читає вкладку з маршруту й пише її туди |
| `src/features/documents/ui/DocumentCardTabs/DocumentCardTabs.tsx` | Отримує `tab` і `onTabChange` пропсами |
| `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.tsx` | Посилання на операцію й на майно, тег стану |
| `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.module.css` | Створюється: вага посилання й підпис номера |
| `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab/DocumentLinksTab.tsx` | «Відкрити» зникає, посилається ідентичність |
| `src/features/inventory/ui/InventoryCardTabs/InventoryDocumentsTab.tsx` | Колонка «Дія» зникає |
| `docs/status.md` | Пункт 8 закривається, твердження про проведену операцію виправляються |

## Ухвалені рішення

- **54. Посилається ідентичність, дія-дублікат зникає.** Клікають те, що названо: номер документа, інвентарний номер, назву типу операції. Колонка «Відкрити» поруч із тим самим посиланням — два контроли на одну дію, що §8 забороняє прямо, а `docs/rules/renderer.md` §10 називає причиною неоднозначної клавіатурної поведінки рядка.
- **55. Стан операції в картці документа — тег, і тільки тег.** «Проведено»/«Чернетка» вже є в DTO. Позначка «редаговано» не додається: `LinkedOperationDto` її не несе, а нове правило робить її беззмістовною.
- **56. Вкладка картки документа живе в маршруті.** Дзеркало до картки майна. Без цього `BackButton` після переходу «картка документа → операція → назад» повертає на «Реквізити» замість вкладки, з якої пішли, — а саме цей маршрут пункт 8 робить щоденним.
- **57. Спільного `EntityLink` немає.** `Link` плюс колокейтний CSS у кожній фічі. Обгортка над `Link`, яка додає лише вагу шрифту, — те, що `docs/rules/renderer.md` §6 називає дефектом.
- **58. Місце, особа, книга, журнал і статус лишаються текстом.** Власного екрана не мають; перехід у відфільтрований список §8 називає лише для головної, і його вирішить пункт 10 одним форматом на всі чотири переліки.
- **Поза межами.** Зв'язок документа з майном без операції (`todo.md`) — нова модель даних, а не посилання.

## Перевірка

У кожній задачі, після зміни коду:

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

`pnpm` немає в PATH bridge-сесії, а `vitest` там падає на native-модулях, зібраних під macOS. Повний гейт `pnpm typecheck && pnpm lint && pnpm test` виконується на машині користувача перед комітом; backend не змінюється, тому тести мають лишитись зеленими без правок.

Ручний прохід наприкінці описано в Задачі 7.

---

### Задача 1: Прибрати мертвий код видалення проведеної операції

**Файли:**
- Видалити: `src/features/operations/ui/DeletePostedOperationModal/DeletePostedOperationModal.tsx`
- Видалити: `src/features/operations/ui/DeletePostedOperationModal/index.ts`
- Видалити: `src/features/operations/model/deletion-consequences.ts`
- Створити: `src/features/operations/lib/formatHolderLabel.ts`
- Змінити: `src/features/operations/ui/OperationTable/OperationTable.tsx` (рядок 6, рядки 42–46)
- Змінити: `src/features/operations/api/operation-api.ts` (рядки 123–137)

**Інтерфейси:**
- Споживає: `OperationJournalRowDto` з `src/shared/contracts.ts`.
- Віддає: `formatHolderLabel(locationName: string | null, personName: string | null): string` — використовує Задача 1 в `OperationTable`; більше ніхто.

Контекст: комміт `14377c4` прибрав із картки операції дію видалення проведеної операції. Модалка наслідків, чистий розрахунок наслідків і мутація лишились без жодного споживача. CLAUDE.md забороняє мертвий код; `holderLabel` — єдина функція того модуля, яка ще потрібна, і назва «наслідки видалення» для неї оманлива.

- [ ] **Крок 1: Переконатись, що споживачів справді немає**

```bash
grep -rn "DeletePostedOperationModal\|deletionConsequences\|BalanceConsequence\|useDeletePostedOperationMutation" src
```

Очікується: збіги лише всередині самих файлів, які видаляються, та в їхніх `index.ts`. Якщо знайдеться інший споживач — зупинитись і повідомити; задача побудована на тому, що код мертвий.

- [ ] **Крок 2: Створити модуль форматування тримача**

`src/features/operations/lib/formatHolderLabel.ts`:

```ts
/** Місце й особа не мають власного екрана (§8), тому лишаються текстом. */
export function formatHolderLabel(
  locationName: string | null,
  personName: string | null,
): string {
  if (locationName === null) {
    return '—';
  }
  return personName === null ? locationName : `${locationName} (${personName})`;
}
```

- [ ] **Крок 3: Перевести `OperationTable` на новий модуль**

У `src/features/operations/ui/OperationTable/OperationTable.tsx` замінити рядок 6:

```ts
import { holderLabel } from '../../model/deletion-consequences';
```

на:

```ts
import { formatHolderLabel } from '../../lib/formatHolderLabel';
```

і обидва виклики у `movementLabel`:

```ts
function movementLabel(operation: OperationJournalRowDto): string {
  const source = formatHolderLabel(operation.sourceLocationName, operation.sourcePersonName);
  const destination = formatHolderLabel(
    operation.destinationLocationName,
    operation.destinationPersonName,
  );
```

Решта тіла функції не змінюється.

- [ ] **Крок 4: Видалити мертві файли й мутацію**

```bash
rm -r src/features/operations/ui/DeletePostedOperationModal
rm src/features/operations/model/deletion-consequences.ts
```

У `src/features/operations/api/operation-api.ts` видалити цілком функцію `useDeletePostedOperationMutation` разом із її коментарем:

```ts
export function useDeletePostedOperationMutation(operationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (): Promise<void> =>
      invokeAccountingApi(
        () => window.accountingApi.operations.deletePosted(operationId),
        'Не вдалося видалити проведену операцію',
      ),
    // Залишки й пов'язані документи належать іншим фічам; їхню інвалідацію
    // викликає екран, який знає, які саме картки зачепило (Task 15).
    onSuccess: async () => invalidateOperations(queryClient, operationId),
    retry: false,
  });
}
```

`window.accountingApi.operations.deletePosted` у preload і канал у main лишаються: бекенд цей план не чіпає.

- [ ] **Крок 5: Прогнати перевірку**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: обидві команди без помилок. Два давні попередження lint (`Flex` в `InventoryDetailsFields.tsx`, `no-non-null-assertion` в `operation-api.ts`) лишаються — вони не з цієї задачі.

- [ ] **Крок 6: Комміт**

```bash
git add -A src/features/operations
git commit -m "refactor(operations): прибрати мертвий код видалення проведеної операції"
```

---

### Задача 2: Сторож на формі редагування проведеної операції

**Файли:**
- Змінити: `src/features/operations/pages/OperationEditPage/OperationEditPage.tsx`

**Інтерфейси:**
- Споживає: `useOperationCardQuery` з `../../api/operation-api`, `OperationCardDto.state`.
- Віддає: нічого; це екран.

Контекст: посилань на `/operations/$operationId/edit` для проведеної операції в інтерфейсі більше немає, але маршрут відкривається вручну, закладкою або зі старої вкладки — і зараз пропонує «Провести операцію» для вже проведеної. Сторож робить правило видимим замість того, щоб покладатись на відсутність кнопки.

- [ ] **Крок 1: Додати сторож після перевірок стану запиту**

У `OperationEditPage` одразу після рядка `const operation = card.data;` вставити:

```tsx
  // Правило «змінити можна лише чернетку» живе поки що в рендерері (див. розділ
  // «Свідоме відхилення від специфікації» плану й запис у todo.md): бекенд усе ще
  // приймає `update` для проведеної операції, тому маршрут закриває екран, а не канал.
  if (operation.state === 'POSTED') {
    return (
      <section aria-labelledby="operation-edit-title">
        <PageTitle id="operation-edit-title" fallbackTo="/operations">
          Редагування операції
        </PageTitle>
        <Alert
          type="info"
          showIcon
          title="Проведену операцію не редагують"
          description={
            <>
              Змінити можна лише чернетку. Помилково проведену операцію виправляють видаленням і
              створенням наново.{' '}
              <Link to="/operations/$operationId" params={{ operationId }}>
                Повернутись до картки операції
              </Link>
            </>
          }
        />
      </section>
    );
  }
```

Усі хуки викликаються вище цього рядка, тому раннє повернення не порушує правил хуків.

- [ ] **Крок 2: Прибрати підказку про позначку «редаговано»**

Наприкінці `return` видалити блок, який тепер недосяжний:

```tsx
        {operation.state === 'POSTED' ? (
          <Typography.Text type="secondary">
            Збереження позначить операцію як редаговану з поточною датою — у журналі, на картці
            операції та в історії картки майна.
          </Typography.Text>
        ) : null}
```

- [ ] **Крок 3: Полагодити імпорти**

`Typography` більше не використовується — прибрати його з імпорту `antd`. Додати `Link` до імпорту з `@tanstack/react-router`:

```tsx
import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, Empty, Space, Spin } from 'antd';
```

- [ ] **Крок 4: Прогнати перевірку**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: без помилок; зокрема жодного `unused import`.

- [ ] **Крок 5: Комміт**

```bash
git add src/features/operations/pages/OperationEditPage/OperationEditPage.tsx
git commit -m "feat(operations): форма редагування відмовляє проведеній операції"
```

---

### Задача 3: Записати борг бекендної валідації

**Файли:**
- Змінити: `todo.md`

Контекст: правило «видалити або змінити можна лише чернетку» зараз тримається лише на рендерері. `PostOperation.update` і `PostOperation.deletePosted` та їхні канали приймають проведену операцію, а `docs/spec.md` §7.2 і §15.14 досі описують протилежне.

- [ ] **Крок 1: Дописати розділ у кінець `todo.md`**

```markdown
## Редагування й видалення лише чернетки

Прийнято правило: змінити або видалити операцію можна лише поки вона чернетка. Проведена операція незмінна; помилковий запис виправляється видаленням і створенням наново, коли для видалення з'явиться дозволений шлях.

Зараз правило тримається лише на рендерері: картка операції не показує дій для проведеної операції, а форма редагування відмовляє за станом. Бізнес-логіка його не знає — `PostOperation.update` і `PostOperation.deletePosted` приймають проведену операцію, канали `accounting:operations:update` і `accounting:operations:delete-posted` теж.

Потрібно:

- перенести правило в `PostOperation`: `update` відмовляє, якщо збережений стан операції `POSTED`; `deletePosted` або зникає, або відмовляє так само;
- повернути типізовану відмову зі стабільним кодом на межу IPC;
- покрити правило backend-тестами;
- привести `docs/spec.md` §7.2, §7.3 і критерій §15.14 у відповідність до нього — доти вони описують знятий сценарій.
```

- [ ] **Крок 2: Комміт**

```bash
git add todo.md
git commit -m "docs: борг — валідувати правило «лише чернетка» в бекенді"
```

---

### Задача 4: Вкладка картки документа переїжджає в маршрут

**Файли:**
- Створити: `src/features/documents/model/document-card-search-params.ts`
- Змінити: `src/features/documents/routes.tsx`
- Змінити: `src/features/documents/pages/DocumentCardPage/DocumentCardPage.tsx`
- Змінити: `src/features/documents/ui/DocumentCardTabs/DocumentCardTabs.tsx`

**Інтерфейси:**
- Споживає: нічого з попередніх задач.
- Віддає: `documentCardSearchParamsSchema`, тип `DocumentCardTab` (`'details' | 'documents' | 'operations'`), `toDocumentCardTab(value: string): DocumentCardTab`. `DocumentCardTabs` набуває пропсів `tab: DocumentCardTab` і `onTabChange: (tab: DocumentCardTab) => void`.

Контекст: активна вкладка — стан, який має пережити навігацію, тож ним володіє маршрут (`docs/rules/renderer.md` §1). Дзеркало до `inventory-card-search-params.ts`.

- [ ] **Крок 1: Створити схему search-параметрів**

`src/features/documents/model/document-card-search-params.ts`:

```ts
import { z } from 'zod';

export const documentCardTabSchema = z.enum(['details', 'documents', 'operations']);

export type DocumentCardTab = z.infer<typeof documentCardTabSchema>;

// `.default` лишає `search` необов'язковим для викликачів: посилання з іншого екрана
// відкриває картку, не називаючи вкладки.
export const documentCardSearchParamsSchema = z.object({
  tab: documentCardTabSchema.catch('details').default('details'),
});

export type DocumentCardSearchParams = z.infer<typeof documentCardSearchParamsSchema>;

// Ant Design віддає активовану вкладку звичайним рядком; звуження належить сюди, не JSX.
export function toDocumentCardTab(value: string): DocumentCardTab {
  return documentCardTabSchema.catch('details').parse(value);
}
```

- [ ] **Крок 2: Підключити схему до маршруту**

У `src/features/documents/routes.tsx` додати імпорт і `validateSearch`:

```ts
import { documentCardSearchParamsSchema } from './model/document-card-search-params';
```

```ts
  const cardRoute = createRoute({
    getParentRoute: () => parentRoute,
    path: '/documents/$documentId',
    validateSearch: documentCardSearchParamsSchema,
    component: DocumentCardPage,
  });
```

- [ ] **Крок 3: Сторінка читає вкладку з маршруту й пише її туди**

У `DocumentCardPage.tsx` після рядка з `useParams` додати:

```tsx
  const { tab } = documentCardRoute.useSearch();
  const navigate = documentCardRoute.useNavigate();
```

і передати вкладку вкладкам:

```tsx
        <DocumentCardTabs
          document={document}
          tab={tab}
          onTabChange={(nextTab) => navigate({ search: (current) => ({ ...current, tab: nextTab }) })}
        />
```

Функціональний апдейтер обов'язковий: він зберігає параметри, якими ця зміна не володіє.

- [ ] **Крок 4: Вкладки приймають стан пропсами**

У `DocumentCardTabs.tsx` замінити тип пропсів і `Tabs`:

```tsx
import { Card, Tabs, theme } from 'antd';
import type { useDocumentCardQuery } from '../../api/document-api';
import { toDocumentCardTab, type DocumentCardTab } from '../../model/document-card-search-params';
import { DocumentDetailsTab } from './DocumentDetailsTab';
import { DocumentLinksTab } from './DocumentLinksTab';
import { DocumentOperationsTab } from './DocumentOperationsTab';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentCardTabsProps {
  document: DocumentCardData;
  tab: DocumentCardTab;
  onTabChange: (tab: DocumentCardTab) => void;
}

export function DocumentCardTabs({ document, tab, onTabChange }: DocumentCardTabsProps) {
  const { token } = theme.useToken();

  return (
    <Card
      variant="outlined"
      style={{ boxShadow: token.boxShadowTertiary }}
      styles={{ body: { paddingTop: 0 } }}
    >
      <Tabs
        activeKey={tab}
        onChange={(nextTab) => onTabChange(toDocumentCardTab(nextTab))}
        items={[
          {
            key: 'details' satisfies DocumentCardTab,
            label: 'Реквізити',
            children: <DocumentDetailsTab document={document} />,
          },
          {
            key: 'documents' satisfies DocumentCardTab,
            label: `Пов'язані документи (${document.linkedDocuments.length})`,
            children: <DocumentLinksTab document={document} />,
          },
          {
            key: 'operations' satisfies DocumentCardTab,
            label: `Операції (${document.linkedOperations.length})`,
            children: <DocumentOperationsTab document={document} />,
          },
        ]}
      />
    </Card>
  );
}
```

`defaultActiveKey` зникає: другий власник тієї самої величини не лишається.

- [ ] **Крок 5: Прогнати перевірку**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: без помилок.

- [ ] **Крок 6: Комміт**

```bash
git add src/features/documents
git commit -m "feat(documents): активна вкладка картки живе в маршруті"
```

---

### Задача 5: Посилання й стан операції у вкладці «Операції» картки документа

**Файли:**
- Змінити: `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.tsx`
- Створити: `src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab/DocumentOperationsTab.module.css`

**Інтерфейси:**
- Споживає: `DocumentCardData['linkedOperations']` — `LinkedOperationDto` з полями `id`, `operationTypeName`, `state`, `operationDate`, `lines`; кожен рядок — `LinkedOperationLineDto` з `inventoryItemId`, `inventoryNumber`, `inventoryName`, `unit`, `quantityMilli`.
- Віддає: нічого; це частина `ui`.

Це основна робота пункту: рядок таблиці §8 «картка документа → свої операції; інвентарні номери в їхніх рядках» зараз не виконано взагалі — обидві згадки лишаються текстом, хоча ідентифікатори вже поруч.

- [ ] **Крок 1: Створити CSS-модуль**

`DocumentOperationsTab.module.css`:

```css
.operationLink {
  font-weight: 600;
}

.inventoryNumber {
  display: block;
  margin-top: 2px;
  font-size: 12px;
}
```

- [ ] **Крок 2: Переписати компонент**

```tsx
import { Link } from '@tanstack/react-router';
import { Card, Empty, Flex, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { formatQuantity } from '../../../../../renderer/lib/utils';
import type { useDocumentCardQuery } from '../../../api/document-api';
import styles from './DocumentOperationsTab.module.css';

type DocumentCardData = NonNullable<ReturnType<typeof useDocumentCardQuery>['data']>;

interface DocumentOperationsTabProps {
  document: DocumentCardData;
}

export function DocumentOperationsTab({ document }: DocumentOperationsTabProps) {
  if (document.linkedOperations.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Пов'язаних операцій немає" />;
  }

  return (
    <Flex vertical gap="middle">
      {document.linkedOperations.map((operation) => (
        <Card
          key={operation.id}
          type="inner"
          size="small"
          title={
            <Flex align="center" gap="small" wrap>
              <Link
                to="/operations/$operationId"
                params={{ operationId: operation.id }}
                className={styles.operationLink}
              >
                {operation.operationTypeName}
              </Link>
              {operation.state === 'POSTED' ? (
                <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
              ) : (
                <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>
              )}
            </Flex>
          }
          extra={
            <Typography.Text type="secondary">
              {dayjs(operation.operationDate).format('DD.MM.YYYY')}
            </Typography.Text>
          }
        >
          <Flex vertical gap="small">
            {operation.lines.map((line) => (
              <Flex
                key={line.inventoryItemId}
                justify="space-between"
                align="center"
                gap="middle"
                wrap
              >
                <div>
                  <Typography.Text strong>{line.inventoryName}</Typography.Text>
                  <Link
                    to="/inventory/$inventoryId"
                    params={{ inventoryId: line.inventoryItemId }}
                    className={styles.inventoryNumber}
                  >
                    Інв. № {line.inventoryNumber}
                  </Link>
                </div>

                <Typography.Text>{formatQuantity(line.quantityMilli, line.unit)}</Typography.Text>
              </Flex>
            ))}
          </Flex>
        </Card>
      ))}
    </Flex>
  );
}
```

Три зміни проти теперішнього коду: назва типу операції стала посиланням на її картку; інвентарний номер став посиланням на картку майна; додано тег стану, як у журналі. Дата тепер форматується `DD.MM.YYYY`, а не показується сирим ISO-рядком — той самий формат, що на всіх інших екранах. Примітив руху не показується ніде (§8.4).

- [ ] **Крок 3: Прогнати перевірку**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: без помилок.

- [ ] **Крок 4: Комміт**

```bash
git add src/features/documents/ui/DocumentCardTabs/DocumentOperationsTab
git commit -m "feat(documents): операції картки ведуть на операцію й на майно"
```

---

### Задача 6: Одна ціль — одне посилання

**Файли:**
- Змінити: `src/features/documents/ui/DocumentCardTabs/DocumentLinksTab/DocumentLinksTab.tsx`
- Змінити: `src/features/inventory/ui/InventoryCardTabs/InventoryDocumentsTab.tsx`

**Інтерфейси:**
- Споживає: `DocumentCardData['linkedDocuments']` (`DocumentDto`), `InventoryCardDto['documents']` (`InventoryDocumentDto`).
- Віддає: нічого.

Обидва переліки ведуть на картку документа двічі: один раз ідентичністю, другий — окремою дією «Відкрити». §8 залишає один спосіб виконати одну дію, і посилається саме назва сутності.

- [ ] **Крок 1: `DocumentLinksTab` — посилається номер, дія зникає**

Замінити тіло переліку пов'язаних документів:

```tsx
        <Flex vertical>
          {document.linkedDocuments.map((linked, index) => (
            <div key={linked.id}>
              <Typography.Text type="secondary" style={{ display: 'block' }}>
                {linked.documentTypeName}
              </Typography.Text>
              <Link to="/documents/$documentId" params={{ documentId: linked.id }}>
                <Typography.Text strong>{linked.number ?? 'Без номера'}</Typography.Text>
              </Link>

              {index < document.linkedDocuments.length - 1 ? (
                <Divider style={{ margin: '12px 0' }} />
              ) : null}
            </div>
          ))}
        </Flex>
```

Зовнішній `Flex justify="space-between"` зникає разом із дією: у рядку лишився один блок, розсувати більше нічого.

- [ ] **Крок 2: `InventoryDocumentsTab` — прибрати колонку «Дія»**

Видалити з масиву `columns` останній елемент цілком:

```tsx
    {
      title: 'Дія',
      align: 'right',
      render: (_: unknown, document) => (
        <Link to="/documents/$documentId" params={{ documentId: document.id }}>
          Відкрити
        </Link>
      ),
    },
```

Посилання в колонці «Документ» лишається єдиним переходом рядка. Імпорт `Link` у файлі потрібен і далі — його використовують колонка «Документ» і перелік пов'язаних операцій у розгорнутому рядку.

- [ ] **Крок 3: Прогнати перевірку**

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: без помилок; якщо lint повідомляє про невикористаний імпорт у `DocumentLinksTab` — прибрати саме його.

- [ ] **Крок 4: Комміт**

```bash
git add src/features/documents/ui/DocumentCardTabs/DocumentLinksTab src/features/inventory/ui/InventoryCardTabs/InventoryDocumentsTab.tsx
git commit -m "feat: одна ціль — одне посилання в переліках карток"
```

---

### Задача 7: Ручний прохід, документація, видалення плану

**Файли:**
- Змінити: `docs/status.md`
- Видалити: `docs/superpowers/plans/2026-08-30-cross-screen-links.md`

- [ ] **Крок 1: Повний гейт на машині користувача**

```bash
pnpm typecheck && pnpm lint && pnpm test
```

Очікується: типи й lint чисті (два давні попередження лишаються), backend-тести зелені без правок — бекенд не змінювався.

- [ ] **Крок 2: Ручний прохід**

```bash
pnpm start
```

Перевірити по черзі:

1. Картка документа з пов'язаною операцією: назва типу операції веде на `/operations/$operationId`; інвентарний номер рядка веде на `/inventory/$inventoryId`; тег стану відповідає стану операції; дата — `DD.MM.YYYY`.
2. Вкладка «Операції» → перехід на операцію → «Назад»: повертає на вкладку «Операції», не на «Реквізити». Адресний рядок містить `tab=operations`.
3. Рукописна адреса `#/documents/<id>?tab=казна-що` відкриває «Реквізити», а не падає.
4. Вкладка «Пов'язані документи»: номер документа — єдине посилання в рядку, окремої дії «Відкрити» немає.
5. Картка майна → «Документи»: колонки «Дія» немає, «№ …» веде на картку документа; розгорнутий рядок веде на операції.
6. Картка проведеної операції: дій редагування й видалення немає.
7. Рукописна адреса `#/operations/<id проведеної>/edit` показує відмову з посиланням на картку, а не форму.
8. Картка чернетки: «Редагувати», «Провести операцію» і «Видалити чернетку» працюють, як раніше.

- [ ] **Крок 3: Оновити `docs/status.md`**

Відредагувати три місця:

1. Рядок «Звірка з кодом» — поставити поточну дату й підсумок гейта.
2. Розділ 3, рядок «§8.3 Операції — картка»: прибрати обіцянку показу наслідків перед видаленням проведеної операції та згадку про редагування проведеної; описати, що дії редагування, проведення й видалення доступні лише для чернетки, а правило поки що тримається рендерером — борг записано в `todo.md`. Так само виправити рядок «§8.3 Операції — редагування й проведення» й абзац §4 про критерій 14.
3. Розділ 3, рядок «§8 Наскрізні посилання» — перевести з «Частково» в «Готово»: картка документа веде на свої операції та на інвентарні номери їхніх рядків, картка майна й картка операції вели вже раніше; активна вкладка картки документа живе в маршруті; переліки мають по одному посиланню на ціль; місце, особа, книга, журнал і статус лишаються текстом до пункту 10.
4. Розділ 5, пункт 8 — позначити `[x]` і описати зроблене одним абзацом із посиланнями на рішення 54–58.
5. Розділ 6 — прибрати запис про теку `InventorySummary.tsx/` (виправлено раніше) і додати запис про свідоме відхилення від §7.2/§15.14 з умовою перегляду («лише чернетка», борг у `todo.md`).

- [ ] **Крок 4: Видалити план і закомітити**

```bash
rm docs/superpowers/plans/2026-08-30-cross-screen-links.md
git add docs/status.md docs/superpowers/plans
git commit -m "docs: пункт 8 виконано — наскрізні посилання"
```
