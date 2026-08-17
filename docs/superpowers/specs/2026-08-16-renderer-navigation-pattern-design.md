# Навігаційний pattern рендерера — технічний дизайн

Дата: 2026-08-16
Статус: чинний. Уточнює `docs/rules/renderer.md` §2 і §3 та розділ «Features and folders» у `CLAUDE.md`. Не змінює бізнес-специфікацію й не торкається `domain`, `application`, `infrastructure`, `main`, `preload`.

Документ фіксує **один** спосіб розкладати екран на маршрут, сторінку й частини: хто читає роутер, хто навігує, що їде через props, де лежать файли. Мета — не полагодити Inventory, а зробити його еталоном, за яким наступні CRUD-екрани будуються без нових архітектурних рішень.

---

## 1. Проблема

Правила рендерера сьогодні тягнуть у два боки, і код Inventory стоїть по обидва боки лінії одночасно.

- §2 «Dependencies: ambient versus domain»: навігація — ambient-можливість, її беруть з хука; prop, який лише передає те, що вже дає контекст, слід видалити.
- §3 «Routes»: «A route component is an adapter. It reads path and search params and hands them to a screen component as plain values. Screen components do not read the router for their own identity.»

Наслідок у коді:

- `InventoryListRoute` читає `useSearch` і `useNavigate` та передає `params` і `setParams` у `InventoryPage`. `setParams` — це замикання над `navigate`, тобто рівно той prop, який §2 наказує видалити. План міграції (`2026-08-15-tanstack-router-migration.md`, Task 1) обіцяв `InventoryPage()` без props; Task 3 повернув props із обґрунтуванням «це доменні значення».
- `InventoryTable` викликає `useNavigate` напряму — за §2 правильно, за §3 сумнівно.
- Обидва inline-адаптери в `routes.tsx` супроводжуються коментарями про те, що `listRoute.useSearch()` не звужується всередині generic-фабрики.
- Тека `pages/` з'явилася в комміті `658a5ec`, але не описана в `CLAUDE.md`, а спец документів (`2026-08-15-documents-screen-design.md`) кладе сторінки в `ui/`.

Без єдиного рішення кожен наступний екран відтворить цю розбіжність.

---

## 2. Рішення: роутер живе всередині фічі

Маршрут лише оголошує шлях і схему search params. Сторінка бере свою ідентичність і фільтри з роутера сама. Будь-який компонент фічі переходить на інший екран через `useNavigate` або `Link`. Navigation-callbacks через props не передаються.

### 2.1. Хто чим володіє

| Рівень | Роутер | React Query | Володіє | Приймає |
|---|---|---|---|---|
| `routes.tsx` | `createRoute`, `validateSearch` | — | оголошення маршрутів, `NavigationItem` | `parentRoute` |
| `pages/XPage.tsx` | `getRouteApi(...).useParams()`, `.useSearch()` — або делегує це власному `model`-хуку | викликає хуки з `api` | композицію екрана, стани loading / empty / error | нічого: сторінка без props |
| `model/useX...` | `.useSearch()`, `.useNavigate()` | володіє параметрами ключа запиту | перехід «фільтр → запит», дебаунс | доменні значення |
| `api/x-api.ts` | — | ключі й `queryOptions` (приватні) | єдиний доступ до `window.accountingApi` | запити як доменні значення |
| `ui/XTable.tsx`, `XForm.tsx` | лише `useNavigate` / `Link` | — | одну зрозумілу частину екрана | DTO, доменні значення, обробники |
| `renderer/lib` | нічого | — | презентаційний листок | усе через props |

### 2.2. Дві межі, які знімають суперечність

**Сторінка читає свою ідентичність з маршруту.** Це свідома відмова від другого речення §3. Route-компонент-адаптер зникає, `routes.tsx` стає декларативним, коментарі про generic narrowing зникають разом із ним. Ціна: сторінка прив'язана до одного літерала шляху. `getRouteApi` тримає цей літерал в одному місці на модуль і звіряє його з деревом маршрутів під час компіляції.

**Частина екрана (`ui/`) навігує, але не читає route state.** `useNavigate` і `Link` — так; `useSearch` і `useParams` — ні. Розмежування проходить по власності стану, а не по типу виклику:

- *змінити route-backed стан поточного екрана* (запит, сторінка пагінації, активна вкладка) частина не може — цим станом володіє `model`, тому частина повідомляє подію нагору (`onPageChange`);
- *перейти на інший екран* частина робить сама (`navigate({ to: '/inventory/$inventoryId', params })`), бо це не стан цього екрана.

Тому `onPageChange` у таблиці залишається prop, а `onInventoryOpen` не з'являється.

### 2.3. Чому не альтернативи

**Роутер лише на краю** (route-адаптер віддає `params` і `setParams` вниз) — теперішній стан списку. Відхилено з чотирьох причин:

1. `setParams` порушує §2 буквально: це `navigate`, перевдягнений у доменне значення.
2. Аргумент про testability не працює: §9 забороняє мокати роутер і вимагає монтувати справжній з `createMemoryHistory`. Callback-prop не спрощує тест — він створює фейк, який тестує сам себе.
3. Аргумент про перевикористання не працює: `InventoryTable` знає DTO майна, українські заголовки колонок і формати кількості. Прив'язка до роутера — найслабша з його прив'язок, і переносити його нікуди. Справжня межа перевикористання в цьому проєкті — `renderer/lib`, а не таблиця конкретної фічі.
4. Ціна: кожен новий фільтр торкається трьох модулів замість одного.

**Власний typed facade** (константи шляхів плюс `useInventoryNavigation()`) — відхилено розділом 3: роутер уже дає те, заради чого будують facade.

---

## 3. Типобезпечна навігація

### 3.1. Що вже забезпечує TanStack Router

`@tanstack/react-router` 1.170.29, зареєстрований через `declare module '@tanstack/react-router' { interface Register { router: ReturnType<typeof createAppRouter> } }` у `src/renderer/app/router.tsx`. Перевірено емпірично: тимчасовий файл із навмисними помилками, прогін `npx tsc --noEmit`.

| Помилка в коді | Реакція компілятора |
|---|---|
| `to: '/inventory/$inventoryIdTYPO'` | TS2820, з підказкою «Did you mean `'/inventory/$inventoryId'`?» |
| `params: { wrongParam: 'x' }` | TS2353, невідома властивість |
| `search: { pageTYPO: 2 }` | TS2353, звірено зі схемою `validateSearch` |
| `const n: number = useSearch({ from: '/inventory' }).query` | TS2322: `query` звужено до `string` |
| `const n: number = useParams({ from: '/inventory/$inventoryId' }).inventoryId` | TS2322 |
| те саме через `getRouteApi('/inventory').useSearch()` | ті самі помилки; шлях обмежено переліком зареєстрованих маршрутів |

Вимога «помилка в route / params / search → TypeScript error, а не runtime bug» виконана без жодної власної абстракції.

### 3.2. Два заборонні правила

**Константи для шляхів не вводяться.** `'/inventory/$inventoryId'` — не magic string, а типізований ідентифікатор із автодоповненням і підказкою компілятора. Константа перетворила б перевірене значення на змінну, приховала б підказку «Did you mean» і продублювала реєстр, який роутер уже веде.

**Власні typed hooks поверх router API не пишуться.** `getRouteApi(path)` і є санкціонованою обгорткою: один літерал на модуль, ті самі гарантії.

### 3.3. Залишковий ризик і чим він закривається

TypeScript перевіряє, що шлях у `getRouteApi` існує, але не те, що саме цей маршрут монтує цю сторінку. Закривається двома дешевими засобами: один виклик `getRouteApi` на початку модуля сторінки (не всередині компонента, не в кількох місцях), і тест екрана, що монтує справжній роутер на цьому URL — він падає голосно, якщо літерал не той.

### 3.4. Оновлення search params

Тільки функціональним апдейтером, щоб чужі параметри в URL не зникали:

```ts
navigate({ to: '/inventory', search: (current) => ({ ...current, ...next }) });
```

### 3.5. Форма схеми search params: `.catch(...).default(...)` і сама схема у `validateSearch`

Це не стилістична деталь, а умова того, щоб pattern взагалі працював. TanStack виводить обов'язковість `search` при навігації з **вхідного** типу `validateSearch`. Теперішній `validateSearch: parseInventorySearchParams` — функція, що приймає `Record<string, unknown>`, тож вхід обов'язковий, і `navigate({ to: '/inventory' })` не компілюється: викликач мусив би знати чужі параметри.

Перевірено пробою (zod 4.4.3): якщо у `validateSearch` передати саму схему, а поля оголосити як `.catch(x).default(x)`, вхід стає необов'язковим, а вихід лишається повністю визначеним.

```ts
export const inventorySearchParamsSchema = z.object({
  query: z.string().catch('').default(''),
  page: z.coerce.number().int().positive().catch(1).default(1),
});
```

| Виклик | До | Після |
|---|---|---|
| `navigate({ to: '/inventory' })` | помилка: «Property `search` is missing» | компілюється |
| `navigate({ to: '/inventory/$inventoryId', params })` з вкладкою в search | помилка: «Property `search` is missing» | компілюється |
| `useSearch().page` | `number` | `number` |
| `useSearch().tab` | — | `'edit' \| 'holders' \| 'history' \| 'documents'` |

Наслідок: обгортки `parseXSearchParams` більше не потрібні й видаляються — схема сама є контрактом. `.catch(...)` лишається обов'язковим на кожному полі: відредагований вручну URL має давати значення за замовчуванням, а не виняток. Схема лишається `z.object`, не `z.strictObject`.

Без цього правила `InventoryTable` не змогла б відкрити картку, не вказавши її вкладку, а оболонка — перейти в «Майно», не знаючи про фільтри майна. Тобто саме воно тримає межу «частина екрана не знає параметрів чужого екрана».

### 3.6. `NavigationItem.path` типізується маршрутами

`path: string | null` мовчки вимикає перевірку: рядкове значення не звужується до переліку маршрутів, і `navigate({ to: item.path })` в оболонці не перевіряється взагалі — помилка в пункті меню сьогодні виявляється лише в рантаймі.

```ts
import type { LinkProps } from '@tanstack/react-router';

export type NavigationItem = {
  readonly key: string;
  readonly label: string;
  readonly path: LinkProps['to'] | null;
};
```

Перевірено пробою: `path: '/inventoryy'` дає TS2820 з підказкою «Did you mean `'/inventory'`?», `path: null` для ще не існуючого розділу лишається дозволеним, а `navigate({ to: item.path })` після перевірки на `null` компілюється.

---

## 4. Структура фічі

```
src/features/<feature>/
  routes.tsx      маршрути + NavigationItem; імпортує pages/ і власні схеми search params із model/
  pages/          екрани, які монтує маршрут: один файл на маршрут
  model/          route-backed стан, схеми, чисті правила екрана
  api/            єдине місце, що торкається window.accountingApi; ключі приватні
  ui/             частини екрана; не читають route state
  lib/            форматери фічі
  index.ts        createXRoutes + xNavigationItem
```

Створюються лише ті сегменти, які фіча справді має. Напрямок залежностей: `routes → pages → { model, ui, lib }`, `routes → model` (для власних схем search params), `model → api`, `ui → lib`. Назад не імпортує ніхто; `ui` не імпортує `pages`.

### 4.1. Чому `pages/` — окремий сегмент

Тека виправдана не тим, що вже існує, а правилом, яке під новим pattern можна перевірити очима: **у `pages/` лежать екрани, які монтує маршрут, по одному на маршрут, і лише вони разом зі своїми `model`-хуками читають route state.** `ui/` — частини, які сторінка компонує. Це задовольняє вимогу `CLAUDE.md` до теки — окрема відповідальність, архітектурна межа й щонайменше два пов'язані файли — і робить край «маршрут → екран» видимим без читання `routes.tsx`.

### 4.2. Публічний API фічі

`index.ts` віддає рівно `createXRoutes` і `xNavigationItem`. Сторінки поза фічею не монтує ніхто, тож їх експорт — «unnecessarily broad public API» зі списку code review в `CLAUDE.md`. Фіча може також експортувати вузьконаправлену функцію, яку реально імпортує інша фіча — наприклад, `invalidateX(queryClient, id)` — але не ширше; невикористаний експорт лишається «unnecessarily broad public API».

---

## 5. Inventory як еталонна реалізація

| Файл | Зміна |
|---|---|
| `routes.tsx` | суто декларативний: `component: InventoryPage`, `component: InventoryCardPage`; обидва inline-адаптери й обидва коментарі про generic narrowing зникають |
| `pages/InventoryPage.tsx` | без props |
| `model/useInventorySearch.ts` | володіє `getRouteApi('/inventory')`, сам читає search і навігує; сигнатура `useInventorySearch()` |
| `pages/InventoryCardPage.tsx` | бере `inventoryId` з `getRouteApi('/inventory/$inventoryId').useParams()`; prop зникає |
| `ui/InventoryTable.tsx` | без змін по суті: `useNavigate` залишається, `onPageChange` залишається prop |
| `model/inventory-search-params.ts` | поля отримують `.default(...)`, `parseInventorySearchParams` видаляється (розділ 3.5) |
| `model/inventory-card-search-params.ts` | новий: схема вкладки картки (розділ 5.2) |
| `renderer/lib/navigation-item.ts` | `path` типізується як `LinkProps['to'] \| null` (розділ 3.6) |
| `index.ts` | лише `createInventoryRoutes` і `inventoryNavigationItem` |

Поведінка не змінюється — з єдиним винятком із розділу 5.2: ті самі URL, ті самі екрани, ті самі запити. Це рефакторинг під незмінними тестами поведінки.

### 5.1. Наслідок у тестах

`renderRefreshableInventoryCard` і `renderInventoryCardWithObservedDashboard` у `tests/renderer/inventory-page.test.tsx` монтують `InventoryCardPage` напряму з власним `QueryClient`, щоб спостерігати інвалідацію сусіднього запиту. Після зміни сторінці потрібен роутер.

Рішення: `App` отримує необов'язковий prop `queryClient` — такий самий шов композиційного кореня, як наявний `history`, — і ці два тести монтують `App` зі справжнім роутером і власним клієнтом.

Відхилено: лишити картці prop `inventoryId` заради тестів. Це означало б, що pattern порушується саме в тому місці, де його мають перевіряти.

### 5.2. Активна вкладка картки

`InventoryCardPage` тримає активну вкладку в `useState`, тоді як §1 правил рендерера перелічує активну вкладку серед того, чим володіє маршрут. Це наявне відхилення, і еталонна реалізація не може його успадкувати мовчки.

Рішення: вкладка переїжджає в search params картки — `z.enum([...]).catch('edit').default('edit')` за формою з розділу 3.5, читання через той самий `getRouteApi('/inventory/$inventoryId')`. Наслідок для користувача: повернення «назад» відновлює вкладку, з якої пішли. Це єдина зміна поведінки в усьому блоці, і вона узгоджує код із правилом, яке вже записане.

---

## 6. Оновлення документації

`AGENTS.md` у репозиторії немає — його видалено в `d3e8a43`, правила переїхали в `CLAUDE.md`.

| Документ | Зміна |
|---|---|
| `docs/rules/renderer.md` | §3 переписується під цей pattern; §2 отримує розмежування «route state проти переходу на інший екран»; додається таблиця сегментів, напрямок імпортів і форма схеми `.catch().default()` з розділу 3.5; §9 доповнюється швом `queryClient` |
| `CLAUDE.md` | у «Features and folders» додається сегмент `pages`; у «Code review» — navigation-callback як prop і константа шляху як приводи для зауваження |
| `docs/architecture.md` §4.4 | абзац про те, що екран читає маршрут сам, і чому route-адаптер прибрано |
| `docs/superpowers/specs/2026-08-15-documents-screen-design.md` | `ui/DocumentsPage` і `ui/DocumentCardPage` → `pages/`; звужений `index.ts`; фільтри читає `model`, а не route-адаптер |
| `docs/superpowers/plans/2026-08-15-documents-screen.md` | ті самі місця, щоб план не суперечив спеку |

---

## 7. Критерії приймання

1. `pnpm typecheck && pnpm lint && pnpm test` — чисто.
2. У `src/features/**` немає prop, значення якого є `navigate`, `setParams`, `onXOpen` або інший спосіб передати навігацію вниз.
3. `routes.tsx` фічі не містить визначень компонентів.
4. `useSearch` і `useParams` (зокрема через `getRouteApi`) зустрічаються лише в `pages/` і `model/`.
5. `index.ts` фічі експортує лише фабрику маршрутів і `NavigationItem`.
6. Тимчасовий файл із помилковим `to`, зайвим ключем `params`, зайвим ключем `search` і помилковим `NavigationItem.path` дає чотири помилки компіляції; після перевірки файл видаляється.
7. `navigate({ to: '/inventory' })` і `navigate({ to: '/inventory/$inventoryId', params })` компілюються без вказання `search` (розділ 3.5).
8. Тести поведінки Inventory лишилися незмінними за змістом: правки торкаються лише способу монтування, плюс один новий тест на відновлення вкладки картки з URL.
