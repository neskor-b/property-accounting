# Уніфікований `Page` і навігація у смузі вікна — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Один спільний `Page` на всі чотирнадцять route-екранів: однакова висота шапки, однакова вертикаль старту, одне місце для дій рівня сторінки. Стрілка «Назад» у заголовку веде на **чітко названий батьківський маршрут**, а не по історії; повернення по історії — вперед і назад — переїжджає у смугу вікна разом із написом, де користувач зараз.

**Architecture:** Зріз чисто рендерерний. Жодного каналу IPC, жодного use case, жодної правки схеми, жодної зміни бізнес-правил. Три зони: `renderer/lib/components/Page` (листовий компонент, нічого не знає про маршрути, запити й DTO, окрім типу цілі свого посилання), `renderer/app/WindowChrome` (композиційний корінь — єдиний, хто знає і перелік розділів меню, і стек історії роутера), `src/features/**/pages` та `routes.tsx` (кожен екран віддає свої слоти, кожен вкладений маршрут оголошує власну мітку).

**Tech Stack:** React 19, Ant Design 6, TanStack Router, CSS Modules. Без нових залежностей.

**Spec:** `docs/superpowers/specs/2026-09-09-page-layout-design.md` — з трьома уточненнями, записаними нижче в розділі «Уточнення дизайн-спеки». `docs/spec.md` §8 (правило кнопки «Назад») цим планом уточнюється — див. Task 6.

**Стан на старті:** `main` на коміті `3577a35`, робоче дерево чисте. Дизайн-спека `Page` погоджена, але не реалізована: `PageTitle` і `BackButton` у `src/renderer/lib/components/` живі, `PageTitle` має чотирнадцять споживачів, `BackButton` — рівно одного (`PageTitle`). `ApplicationShell` тримає `.content { padding: 32px }` і дві інертні drag-смуги — `.sidebarChrome` над сайдбаром і `.contentChrome` над робочою областю. `selectedNavigationKey` і перелік `navigationItems` живуть усередині `ApplicationShell.tsx`.

## Global Constraints

- **Зона рендерера.** Усі файли коду цього плану лежать у `src/features` і `src/renderer`. Перед першою правкою прочитати `docs/rules/renderer.md` — `CLAUDE.md` вимагає це явно.
- **Жодного бізнес-правила не змінюється.** Це редизайн: ті самі екрани, ті самі дані, ті самі відмови. Якщо крок плану починає торкатись домену, застосунку чи IPC — крок написано неправильно.
- **Тестів немає й не буде.** `docs/rules/renderer.md` §9 забороняє renderer-, DOM-, snapshot- і E2E-тести. Перевірка зрізу — `pnpm typecheck`, `pnpm lint` і ручний прохід.
- **Гейт.** З Cowork-сесії через міст: `./node_modules/.bin/tsc --noEmit` і `./node_modules/.bin/eslint --ext .ts,.tsx .`. `pnpm` немає в PATH мостової VM. `pnpm test` (бекенд-набір, має лишитись зеленим — цей зріз його не торкається) запускає користувач на своєму Mac.
- **Видалення файлів через міст неможливе.** `device_bash` не має права на `rm`, а `device_request_delete_permission` у цій сесії відхилено класифікатором. Файли, які план видаляє (`PageTitle/`, `BackButton/`), переносяться в `_to_delete/` і видаляються користувачем руками. Тека вже існує з тією самою метою.
- **Git через міст.** `git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG' ... MSG`. Перед кожним записом у git прибрати локи: `mv .git/index.lock .git/HEAD.lock .git/objects/*/tmp_obj_* _to_delete/git-locks/ 2>/dev/null`.
- **Стилі.** `docs/rules/renderer.md` §6a, порядок власників: тема → проп Ant Design → колокейтний CSS-модуль → глобальний `app.css`. Жодного селектора на `.ant-*` там, де вистачає власного елемента; жодного кольору літералом.
- **Доступність.** §10: українська доступна назва в кожного контрола; іконка без тексту несе `aria-label`, декоративна — `aria-hidden="true"`; перехід на інший екран — `Link`, ніколи `div` з `onClick`.
- **Комміт-трейлер.** Кожен комміт закінчується:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
```

## Уточнення дизайн-спеки, ухвалені цим планом

Дизайн-спека від 09.09.2026 лишається чинною повністю, окрім трьох пунктів. Task 6 переносить ці уточнення в сам файл спеки, щоб він не суперечив коду.

**1. `backTo` більше не «зберігає поточну поведінку history/fallback».** Спека писала, що `Page` передає `backTo` наявному `BackButton`, який і далі спершу пробує `history.back()`. Тепер навпаки: стрілка заголовка **завжди** веде на названий маршрут і нікуди більше.

Причина — одна кнопка має один передбачуваний наслідок. Сьогодні та сама стрілка на картці майна повертає то в список майна, то в картку операції, то на головну — залежно від того, звідки прийшли; користувач не може передбачити, куди він потрапить, доки не натисне. `docs/spec.md` §8 уже описує саме нову поведінку («має кнопку "Назад" **до свого батьківського списку**»), тобто код рухається до спеки, а не від неї.

Ціна — стрілка заголовка більше не відновлює фільтри, сторінку й пошук списку, які відновлював `history.back()`. Ця ціна приймається свідомо, бо намір «повернутись точно туди, де я був» отримує власний контрол — стрілку історії у смузі вікна (уточнення 2). Два різні наміри — дві різні кнопки; окремий стор «останні search-параметри списку» відхилено як другий власник стану, яким уже володіє маршрут (`docs/rules/renderer.md` §1).

**2. Смуга вікна дістає навігацію історією й напис поточної позиції.** Спека виносила це за межі («Не входять: breadcrumbs»). Breadcrumbs справді не додаються — вкладеність усього два рівні, і клікабельний сегмент «Майно» дублював би стрілку заголовка, тобто повторив би дефект, який прибрало рішення 54 («одна дія, один спосіб її виконати»). Додається інше: дві стрілки історії (назад / вперед) і **некликабельний** напис «Розділ · Екран» у 44-піксельній смузі, яка сьогодні порожня й лише перетягує вікно. Це той простір, який кастомізація заголовка вікна вже забрала, — він має щось робити.

**3. Геометрія лишається такою, як домовлено:** `.content { padding: 8px 32px 32px }` при незмінних 44px смуги вікна. Верхній відступ падає з 32px до 8px, і разом із нульовим верхнім margin заголовка це дає ті ~40px, яких бракувало.

## Структура файлів

**Створюються:**

- `src/renderer/lib/components/Page/Page.tsx` + `Page.module.css` + `index.ts` — спільна шапка й оболонка екрана.
- `src/renderer/app/WindowChrome/WindowChrome.tsx` + `WindowChrome.module.css` + `index.ts` — смуга вікна над робочою областю: дві стрілки історії та поточна позиція.
- `src/renderer/app/WindowChrome/use-history-position.ts` — підписка на стек історії роутера через `useSyncExternalStore`.
- `src/renderer/app/navigation-items.ts` — перелік розділів меню й `selectedNavigationKey`, витягнуті з `ApplicationShell.tsx`, бо тепер їх читають двоє.

**Змінюються:**

- `src/renderer/lib/components/index.ts` — `Page` замість `PageTitle` і `BackButton`.
- `src/renderer/app/ApplicationShell/ApplicationShell.tsx` + `.module.css` — імпорт переліку розділів, `WindowChrome` замість інертного `.contentChrome`, новий `padding`.
- `src/renderer/app/router.tsx` — типізація `staticData` через `declare module`.
- Усі сім `src/features/*/routes.tsx`, що мають вкладені маршрути — мітка екрана в `staticData`.
- Усі чотирнадцять `src/features/**/pages/*Page.tsx` — перехід на `Page`.
- `src/features/home/pages/HomePage/HomePage.module.css` — зникають `.page`, `.pageHeader`, `.pageHeading`.
- `src/features/operations/pages/OperationCardPage/OperationCardPage.module.css` — зникають `.header`, `.headerMain`, `.headerActions`, `.stack`; `.headerMeta` стає `.subtitle`.
- `docs/rules/renderer.md` (§6 — переписаний абзац про «Назад»; нові §6d і §6e), `docs/spec.md` (§8, один абзац), `docs/architecture.md` (§5.1), `docs/status.md`, дизайн-спека зрізу.

**Переносяться в `_to_delete/`:** `src/renderer/lib/components/PageTitle/`, `src/renderer/lib/components/BackButton/`.

**Не чіпаються:** бекенд цілком, `src/shared/*`, `src/main/*` (смуга вікна вже створена `titleBarStyle` і `titleBarOverlay` — жодної правки в `create-main-window.ts` не потрібно), `src/preload/*`, вміст форм, таблиць, вкладок і карток.

---

### Task 1: `Page`, геометрія оболонки й правило §6d

**Files:**
- Create: `src/renderer/lib/components/Page/Page.tsx`, `Page.module.css`, `index.ts`
- Modify: `src/renderer/lib/components/index.ts`, `src/renderer/app/ApplicationShell/ApplicationShell.module.css`, `docs/rules/renderer.md`
- Test: немає (renderer.md §9)

**Interfaces:**
- Consumes: `LinkProps['to']` і `LinkProps['search']` з `@tanstack/react-router` — рівно стільки роутера, скільки треба, щоб ціль стрілки була типізована реєстрованим деревом маршрутів (перевірено: неіснуючий шлях і невідомий параметр пошуку обидва падають на `tsc`).
- Produces: `Page({ title, subtitle, backTo, backSearch, actions, children })` з барелю `renderer/lib/components`.

Правило §6d пишеться **в цій задачі, до міграції**, а не після неї: інакше межа «що йде в шапку, а що лишається в тілі» стане описом того, що вже зроблено, і перший же новий екран її не знайде.

- [ ] **Крок 1: Написати `Page`**

`src/renderer/lib/components/Page/Page.tsx`:

```tsx
import { useCallback, useId, type ReactNode } from 'react';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { Button, Typography } from 'antd';
import { useLinkProps, type LinkProps } from '@tanstack/react-router';
import styles from './Page.module.css';

type PageProps = {
  readonly title: ReactNode;
  /** Рядок під заголовком: опис екрана, дата й стан картки. Готовий вузол, не дані. */
  readonly subtitle?: ReactNode;
  /** Батьківський список екрана, у який заглибились. Список і головна його не мають (§8 спеки). */
  readonly backTo?: LinkProps['to'];
  /** Параметри пошуку батьківського маршруту, коли він має значущий дефолт не за замовчуванням. */
  readonly backSearch?: LinkProps['search'];
  /** Дії над предметом сторінки. Межа з тілом — docs/rules/renderer.md §6d. */
  readonly actions?: ReactNode;
  readonly children: ReactNode;
};

export function Page({ title, subtitle, backTo, backSearch, actions, children }: PageProps) {
  const titleId = useId();

  return (
    <section className={styles.page} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.heading}>
          {backTo ? <BackLink to={backTo} search={backSearch} /> : null}
          <div className={styles.headingText}>
            {/* Нульовий margin — інлайновим стилем, а не класом модуля: власне правило
                Ant Design (`h3.ant-typography`) специфічніше за клас, і перебивати його
                довелося б `!important` (§6a, порядок власників: проп перед CSS-модулем). */}
            <Typography.Title id={titleId} level={3} style={{ margin: 0 }}>
              {title}
            </Typography.Title>
            {subtitle ? <div className={styles.subtitle}>{subtitle}</div> : null}
          </div>
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}
```

- [ ] **Крок 2: Написати `BackLink` усередині того самого файлу**

Ціль стрілки — один фіксований маршрут із назвою, тому це посилання, а не кнопка з `onClick` (§10). `useLinkProps` дає готові пропси якоря — один елемент, один таб-стоп, справжній `href` у статус-барі; обгортка `<Link><Button/></Link>`, поширена в решті коду для кнопок створення, дала б тут два вкладені інтерактивні елементи.

```tsx
type BackLinkProps = {
  readonly to: NonNullable<LinkProps['to']>;
  readonly search: LinkProps['search'];
};

function BackLink({ to, search }: BackLinkProps) {
  const linkProps = useLinkProps({ to, search });
  return (
    <Button
      {...linkProps}
      type="text"
      aria-label="Назад"
      icon={<ArrowLeftOutlined aria-hidden="true" />}
    />
  );
}
```

Окремий компонент, а не тернарник у тілі `Page`: `useLinkProps` — хук, і викликати його умовно не можна (§7, хуки безумовні на верхньому рівні).

**Якщо `tsc` не приймає розтікання пропсів якоря в `Button`** (`Button` типізує `href` вужче, ніж `ComponentPropsWithRef<'a'>`), запасний варіант — власний `<Link className={styles.back}>` з іконкою всередині, стилізований у CSS-модулі під текстову кнопку (`padding`, `border-radius: var(--ant-border-radius)`, `:hover { background: var(--ant-color-bg-text-hover) }`). Обирати запасний варіант лише після реальної помилки типів, а не наперед.

- [ ] **Крок 3: Написати `Page.module.css`**

```css
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px 24px;
}

.heading {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.headingText {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.subtitle {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  color: var(--ant-color-text-secondary);
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
```

`gap: 16px` на корені задає **одну** відстань між шапкою й тілом і нічого не диктує всередині тіла: у `Page` рівно двоє дітей — `header` і `children`. Власної сітки тіло не отримує (дизайн-спека, розділ «Структура»).

- [ ] **Крок 4: Перепідключити барель**

`src/renderer/lib/components/index.ts` — прибрати `export * from './BackButton';` і `export * from './PageTitle';`, додати першим рядком `export * from './Page';`. Самі теки `PageTitle/` і `BackButton/` живуть до Task 4, бо доти є споживачі.

- [ ] **Крок 5: Підняти вміст робочої області**

`src/renderer/app/ApplicationShell/ApplicationShell.module.css`, правило `.content`:

```css
.content {
  padding: 8px 32px 32px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
```

Смуги `.sidebarChrome` і `.contentChrome` лишаються 44px без змін — під ними живуть кнопки вікна (`hiddenInset` на macOS, `titleBarOverlay` на решті), і зменшувати їх не можна. Змінюється лише те, що після них: 32px → 8px зверху.

- [ ] **Крок 6: Записати §6d у `docs/rules/renderer.md`**

Вставити **між** `## 6c. Explaining a screen: hints and guidance` і `## 7. React 19 in this project`:

```markdown
## 6d. Page layout: one shell, one place for screen-level actions

Every route component renders `renderer/lib`'s `Page` as its outermost element and puts nothing above it. `Page` owns the `<section>`, the `aria-labelledby` wiring, the level-3 heading with zero margin, the optional subtitle line, the back link, the actions row and the single gap between header and body. A screen that draws its own header is a screen whose top edge will drift from every other one.

**The boundary between `actions` and the body is the subject of the screen, not the visual position:**

- **`Page.actions`** carries actions on **what the screen is about** — creating the entity a list lists (`Створити майно`, `Створити операцію`, `Створити документ`), and changing the record a card shows (`Архівувати`, `Провести операцію`, `Редагувати`).
- **The body** carries the controls of the parts inside it — the search field, `Фільтри`, applied-filter chips, a form's own submit buttons, a section's own actions.

The test: would this action still make sense if the block below it were replaced by something else? `Створити майно` would; `Фільтри` would not, because it operates the table it stands next to. Screen-level actions therefore share one row with the title on every screen, and a list's toolbar keeps its own row above its table — the same two rows, in the same order, everywhere.

**At most one `type="primary"` button per header, at most three actions in total.** A header with four actions is a screen that has not decided what it is for; the fourth goes into the body next to what it acts on.

**`Page` never learns about routes, queries, DTOs or business rules.** `title`, `subtitle` and `actions` arrive as ready React nodes built by the screen that owns them; the only thing `Page` knows about routing is the type of its own back link's destination. Loading, error and empty states render *inside* `Page`, so the heading and the way back never disappear while a query is in flight.
```

- [ ] **Крок 7: Прогнати гейт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

На цьому кроці `tsc` має впасти рівно на чотирнадцяти сторінках, які ще імпортують знятий з барелю `PageTitle`, — це очікувано й лікується Task 2 і Task 3. Помилки в самому `Page` — ні.

- [ ] **Крок 8: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src/renderer docs/rules/renderer.md
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: add the shared Page shell and the rule for what its header holds

One component owns the top of every screen: the section, the heading,
the back link, the subtitle and the actions row. The rule for which
actions belong in that row lands with it, before any screen migrates,
so the boundary is a decision rather than a description of whatever the
migration happened to do.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

### Task 2: Шість екранів розділів

**Files:**
- Modify: `src/features/home/pages/HomePage/HomePage.tsx` + `HomePage.module.css`, `src/features/inventory/pages/InventoryPage/InventoryPage.tsx`, `src/features/operations/pages/OperationsPage/OperationsPage.tsx`, `src/features/documents/pages/DocumentsPage/DocumentsPage.tsx`, `src/features/settings/pages/SettingsPage/SettingsPage.tsx`, `src/features/data/pages/DataPage/DataPage.tsx`
- Test: немає

**Interfaces:**
- Consumes: `Page` з Task 1.
- Produces: нічого назовні. Публічні API фіч не змінюються.

Жоден із цих екранів не має `backTo`: розділ — не заглиблення (§8 спеки).

- [ ] **Крок 1: `HomePage`**

`<section className={styles.page}>` → `<Page>`; `styles.pageHeader`, `styles.pageHeading` і `PageTitle` зникають разом із власним `<header>`:

```tsx
  return <Page
    title="Головна"
    subtitle="Стан обліку на сьогодні"
    actions={
      <Dropdown
        menu={{ items: menuItems, onClick: ({ key }) => void navigate({ to: '/operations/new', search: { operationTypeId: key } }) }}
        trigger={['click']}
        disabled={dashboard.quickActions.length === 0}
      >
        <Button type="primary" icon={<PlusOutlined />}>Створити операцію <DownOutlined /></Button>
      </Dropdown>
    }
  >
```

Обгортку `<Flex gap="small" wrap>` навколо `Dropdown` прибрати — це те, чим тепер володіє `.actions`. Решта тіла (чек-ліст, алерти, KPI, сітка секцій) не змінюється; закрити `</Page>` замість `</section>`.

`HomePage.module.css`: видалити `.page`, `.pageHeader`, `.pageHeading` і правило `.pageHeading :global(.ant-typography)`, а також медіазапит `@media (max-width: 720px) { .pageHeader { flex-direction: column } }` — перенесення тепер робить `.header` у `Page.module.css`. Решту файлу не чіпати.

Гілки `isLoading` й `isError` цього екрана лишаються **до** `Page` (ранній `return <HomeDashboardSkeleton />`): головна не має чого показати в шапці, поки не знає, чи є дані, і скелет уже малює власну шапку. Це єдиний виняток із правила «стани всередині `Page`», і він свідомий — див. §6d і Task 3, де решта екранів робить навпаки.

- [ ] **Крок 2: `InventoryPage`**

```tsx
  return (
    <Page
      title="Майно"
      actions={<Link to="/inventory/new"><Button type="primary">Створити майно</Button></Link>}
    >
      <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
        <Flex gap="middle" align="center" justify="space-between">
          <Input.Search … />
          <InventoryFilterDrawer filters={filters} onApply={applyFilters} />
        </Flex>
        …
```

Кнопка створення піднімається на рівень заголовка, у рядку пошуку лишається сам пошук і «Фільтри» — рівно межа §6d. Внутрішній `<Flex gap="small">` навколо шухляди й посилання зникає: у ньому лишився один елемент.

- [ ] **Крок 3: `OperationsPage`**

Той самий рух: `<Link to="/operations/new"><Button type="primary">Створити операцію</Button></Link>` → `actions`. У тілі лишається `<Flex justify="flex-end">` з однією `OperationFilterDrawer`. Пошукового рядка цей екран не має (§8 спеки: список без поля-ідентифікатора його не отримує), тож рядок інструментів складається з однієї кнопки — і це нормально, вона стоїть там само, де на двох сусідніх екранах.

- [ ] **Крок 4: `DocumentsPage`**

Дзеркально до `InventoryPage`: `Створити документ` → `actions`, у рядку лишаються `Input.Search` і `DocumentFilterDrawer`.

- [ ] **Крок 5: `SettingsPage`**

```tsx
  return (
    <Page title="Налаштування обліку">
      <div className={styles.guidance}><GuidanceAlert … /></div>
      <Tabs … />
    </Page>
  );
```

Коментар «Landing-екран цього розділу шапки (§6 renderer.md): назад повертатися нема куди» лишити — він і далі пояснює відсутність `backTo`, лише посилання стає `§6d`.

- [ ] **Крок 6: `DataPage`**

`<Flex vertical gap="large">` з `PageTitle` всередині → `<Page title="Дані й резервні копії">` з `<Flex vertical gap="large">` навколо чотирьох секцій і модалки. Заголовок виходить із цього `Flex`, тож перестає брати участь у його `gap: large`.

- [ ] **Крок 7: Гейт і ручний прохід**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікувані помилки типів лишаються тільки на восьми вкладених екранах (Task 3). Ручний прохід (`pnpm start` у користувача або пізніше, разом із Task 3): шість розділів поспіль, звертаючи увагу на одне — заголовки всіх шести стоять на **одній** вертикалі й на одній висоті, а кнопка створення на трьох списках стоїть в одному місці.

- [ ] **Крок 8: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src/features
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: move the six section screens onto the shared Page

The primary create action leaves the toolbar and joins the title row on
all three lists, so it sits where the home screen has always had it; the
search field and Фільтри stay with the table they operate.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

### Task 3: Вісім вкладених екранів і чіткий маршрут повернення

**Files:**
- Modify: `src/features/inventory/pages/InventoryCreatePage/InventoryCreatePage.tsx`, `InventoryCardPage/InventoryCardPage.tsx`, `src/features/operations/pages/OperationCreatePage/OperationCreatePage.tsx`, `OperationCardPage/OperationCardPage.tsx` + `.module.css`, `OperationEditPage/OperationEditPage.tsx`, `src/features/documents/pages/DocumentCreatePage/DocumentCreatePage.tsx`, `DocumentCardPage/DocumentCardPage.tsx`, `src/features/document-types/pages/DocumentTypeCardPage/DocumentTypeCardPage.tsx`
- Test: немає

**Interfaces:**
- Consumes: `Page` з Task 1.
- Produces: нічого назовні.

Ціль повернення для кожного екрана — його **батьківський список**, а не попередній екран:

| Екран | `backTo` | `backSearch` |
| --- | --- | --- |
| `InventoryCreatePage`, `InventoryCardPage` | `/inventory` | — |
| `OperationCreatePage`, `OperationCardPage`, `OperationEditPage` | `/operations` | — |
| `DocumentCreatePage`, `DocumentCardPage` | `/documents` | — |
| `DocumentTypeCardPage` | `/settings` | `{ tab: 'document-types' }` |

`backSearch` потрібен рівно в одному місці: `/settings` без параметрів відкриває типову вкладку «Типи операцій», тобто повернення з картки типу документа привело б не туди, звідки прийшли. Це не «відновлення стану списку» (від якого план свідомо відмовився), а назва точного місця в батьківському екрані — воно фіксоване й відоме на момент написання коду.

- [ ] **Крок 1: Чотири прості екрани створення**

`InventoryCreatePage`, `OperationCreatePage`, `DocumentCreatePage` — механічна заміна:

```tsx
    <Page title="Створення майна" backTo="/inventory">
      <InventoryCreateForm … />
    </Page>
```

`OperationEditPage` має дві гілки, і обидві дістають той самий `Page title="Редагування операції" backTo="/operations"`: гілка відмови («Проведену операцію не редагують») тримає всередині свій `Alert`, робоча — `OperationForm`. Обгортку `<Space orientation="vertical">` навколо самої лише форми прибрати: вона обгортає один елемент.

- [ ] **Крок 2: `InventoryCardPage`**

Три ранні `return` (`isLoading`, `isError`, `!card.data`) переїжджають **усередину** `Page`, щоб заголовок і стрілка не зникали під час запиту:

```tsx
  if (card.isLoading || card.isError || !card.data) {
    return (
      <Page title="Картка майна" backTo="/inventory">
        {card.isLoading ? <LoadingState description="Завантаження картки майна…" /> : null}
        {card.isError ? <AlertState description="Не вдалося завантажити картку майна" /> : null}
        {!card.isLoading && !card.isError && !card.data ? <EmptyState description="Картку майна не знайдено" /> : null}
      </Page>
    );
  }
```

Заголовок у цій гілці — родова назва екрана, бо імені картки ще не знаємо; в успішній гілці — `inventory.name`. Обидва рядки вже існують у коді, нової копії не вигадуємо.

Успішна гілка: `<Flex justify="space-between">` з `PageTitle` і кнопкою архівування зникає цілком, `Popconfirm` з `Архівувати` переїжджає в `actions` (тільки для активної картки, умова `inventory.isActive` не змінюється). `Alert` про невдале архівування лишається першим елементом тіла — це стан екрана, а не дія; його `style={{ marginBottom: '1rem' }}` прибрати, відстань тепер дає `gap` тіла… — точніше, тіло gap не має, тож обгорнути вміст у наявний `<Flex vertical gap="large">`, як це вже робить `DocumentCardPage`.

- [ ] **Крок 3: `OperationCardPage`**

Найбільша перебудова, бо цей екран має власну шапку з мета-рядком і двома діями:

```tsx
    <Page
      title={operation.operationTypeName}
      backTo="/operations"
      subtitle={
        <>
          <Typography.Text type="secondary">{operationDateLabel(operation.operationDate)}</Typography.Text>
          {isPosted
            ? <Tag color="green" aria-label="Операцію проведено">Проведено</Tag>
            : <Tag color="orange" aria-label="Чернетка операції">Чернетка</Tag>}
        </>
      }
      actions={isPosted ? undefined : <>
        <Link to="/operations/$operationId/edit" params={{ operationId }}><Button>Редагувати</Button></Link>
        <Popconfirm …><Button type="primary" loading={postDraft.isPending}>Провести операцію</Button></Popconfirm>
      </>}
    >
```

Тіло лишається тим самим `<Space direction="vertical" size="large">`: дві картки, два `Alert` і зона видалення чернетки. `Видалити чернетку` **не** переїжджає в `actions` — вона живе у власній зоні з поясненням і стоїть окремо навмисно (три дії в шапці, одна з них небезпечна, — це та межа, яку §6d називає «екран, що не вирішив, для чого він»).

Гілки `isLoading` / `isError` / `!card.data` — так само всередині `Page title="Картка операції" backTo="/operations"`; заразом замінити голі `Spin`, `Alert` і `Empty` на `LoadingState`, `AlertState` і `EmptyState`, якими вже користуються три сусідні картки. Це не розширення обсягу: без цього три картки в застосунку показують три різні порожні стани.

`OperationCardPage.module.css`: видалити `.stack`, `.header`, `.headerMain`, `.headerActions` і медіазапит навколо них; `.headerMeta` видалити слідом — його роль тепер грає `.subtitle` у `Page.module.css`. Лишаються `.dangerZone` і `.dangerCopy`.

- [ ] **Крок 4: `DocumentCardPage`**

`PageTitle` → `Page` з тим самим виразом заголовка; `<Flex vertical gap="large">` лишається тілом; три стани — всередину `Page title="Картка документа" backTo="/documents"`.

- [ ] **Крок 5: `DocumentTypeCardPage`**

Те саме, плюс `backSearch={{ tab: 'document-types' }}`. Родова назва для станів — `Тип документа`.

- [ ] **Крок 6: Гейт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Після цього кроку `tsc` має бути чистим уперше з Task 1: жодного споживача `PageTitle` не лишилось.

- [ ] **Крок 7: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src/features
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: move the eight nested screens onto the shared Page

Each of them now names the list it returns to instead of retracing
history, and its loading, error and empty branches render inside the
shell, so the heading and the way back survive a slow query.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

### Task 4: Прибрати `PageTitle` і `BackButton`, переписати §6

**Files:**
- Move to `_to_delete/`: `src/renderer/lib/components/PageTitle/`, `src/renderer/lib/components/BackButton/`
- Modify: `docs/rules/renderer.md` (§6, останній пункт)
- Test: немає

Обидва компоненти лишились без жодного споживача після Task 3. `BackButton` не переїжджає в `Page` як окремий файл: його вміст — три рядки, і вони вже живуть у `BackLink` усередині `Page.tsx`; окремий компонент із єдиним споживачем був би «обгорткою без семантики» (§6).

- [ ] **Крок 1: Перевірити, що споживачів справді немає**

```bash
grep -rn "PageTitle\|BackButton" src/ docs/ | grep -v "_to_delete"
```

Очікується порожній вивід по `src/`; згадки в `docs/` виправляє Task 6.

- [ ] **Крок 2: Перенести теки**

```bash
mkdir -p _to_delete/removed-components
mv src/renderer/lib/components/PageTitle _to_delete/removed-components/
mv src/renderer/lib/components/BackButton _to_delete/removed-components/
```

`rm` через міст недоступний (Global Constraints). Про `_to_delete/` сказати користувачеві в підсумку сесії — видаляє він.

- [ ] **Крок 3: Переписати останній пункт §6 у `docs/rules/renderer.md`**

Замінити наявний абзац, що починається «A screen reached by drilling into a list — a card, a creation form — renders `renderer/lib`'s `BackButton`…», на:

```markdown
- A screen reached by drilling into a list — a card, a creation form — passes `backTo` to `Page`, naming **that list's own route** (specification §8). A list or landing screen never passes it: there is nothing to return to. The destination is fixed and declared, never `history.back()`: one control, one predictable outcome. The same arrow on the inventory card used to land on the inventory list, an operation card or the home screen depending on how the user arrived, and nothing on screen said which. Returning to exactly where you were — with the list's filters, page and search intact — is a different intent and has its own control, the history arrows in the window chrome (§6e). The one screen that also passes `backSearch` is the document type card, whose parent route needs a named tab; that is naming a place, not restoring a state.
```

- [ ] **Крок 4: Гейт і комміт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src docs/rules/renderer.md
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
refactor: retire PageTitle and BackButton

Both lost their last consumer when the fourteen screens moved onto Page.
The rule they were named in now describes the declared parent route the
header arrow actually takes.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

### Task 5: Смуга вікна — історія й поточна позиція

**Files:**
- Create: `src/renderer/app/navigation-items.ts`, `src/renderer/app/WindowChrome/WindowChrome.tsx`, `WindowChrome.module.css`, `use-history-position.ts`, `index.ts`
- Modify: `src/renderer/app/ApplicationShell/ApplicationShell.tsx` + `.module.css`, `src/renderer/app/router.tsx`, `src/features/inventory/routes.tsx`, `src/features/operations/routes.tsx`, `src/features/documents/routes.tsx`, `src/features/document-types/routes.tsx`
- Test: немає

**Interfaces:**
- Consumes: `router.history` (стек), `useRouterState` (шлях і `staticData` найглибшого збігу), перелік розділів меню.
- Produces: `WindowChrome` — тільки для композиційного кореня. Жодна фіча його не рендерить і не знає про нього.

**Дефект, знайдений при плануванні.** `selectedNavigationKey` зіставляє шлях із `path` пунктів меню, тому `/document-types/$documentTypeId` не збігається ні з чим і провалюється в дефолт `home`: стоячи на картці типу документа, меню підсвічує «Головна». Доти це було майже непомітно; напис у смузі вікна зробив би це «Головна · Тип документа», тобто брехнею на видноті. Тому маршрут дістає ще й `sectionKey`, а `selectedNavigationKey` віддає перевагу оголошеному розділу перед здогадом за шляхом. Це виправляє і підсвітку меню.

- [ ] **Крок 1: Типізувати `staticData`**

`src/renderer/app/router.tsx`, у наявний блок `declare module '@tanstack/react-router'` додати другий інтерфейс:

```ts
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }

  // Дві мітки, які маршрут оголошує про себе для смуги вікна. Маршрут — декларація
  // (§3), тому знання «цей екран зветься "Картка" і належить розділу X» живе там,
  // де оголошено сам маршрут, а не в таблиці відповідностей у композиційному корені.
  interface StaticDataRouteOption {
    /** Мітка екрана у смузі вікна. Кореневий маршрут розділу її не має: його називає меню. */
    readonly screenLabel?: string;
    /** Розділ меню, якому належить маршрут, коли його шлях цього не каже. */
    readonly sectionKey?: string;
  }
}
```

- [ ] **Крок 2: Витягнути перелік розділів**

`src/renderer/app/navigation-items.ts` — перенести з `ApplicationShell.tsx` без змін по суті `navigationItems` (разом із коментарем про `path: null`) і `selectedNavigationKey`, який дістає другий аргумент:

```ts
export function selectedNavigationKey(pathname: string, declaredSectionKey?: string): string {
  if (declaredSectionKey !== undefined) {
    return declaredSectionKey;
  }
  const matches = navigationItems.filter(…);   // тіло без змін
  return matches.at(0)?.key ?? 'home';
}
```

Мапа іконок (`navigationIcons`) лишається в `ApplicationShell.tsx`: це презентація меню, і смузі вікна вона не потрібна.

- [ ] **Крок 3: Написати `use-history-position.ts`**

```ts
import { useCallback, useSyncExternalStore } from 'react';
import { useRouter } from '@tanstack/react-router';

export type HistoryPosition = {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
};

/**
 * Стек історії живе поза React і змінюється без його відома, тому читати його
 * під час рендеру означало б нечистий рендер (§7). `useSyncExternalStore` —
 * саме той інструмент, а не ефект: підписка вже є в роутера. Знімок — рядок,
 * бо знімок мусить бути стабільним значенням: новий об'єкт щоразу дав би
 * нескінченний цикл ререндерів.
 */
export function useHistoryPosition(): HistoryPosition {
  const router = useRouter();
  // Стабільна `subscribe` — той випадок, для якого §7 дозволяє `useCallback`:
  // від її ідентичності залежить, чи не перепідпишеться сховище щорендеру.
  const subscribe = useCallback(
    (onStoreChange: () => void) => router.history.subscribe(onStoreChange),
    [router],
  );
  const snapshot = useSyncExternalStore(
    subscribe,
    () => `${router.history.location.state.__TSR_index}:${router.history.length}`,
  );

  const [index, length] = snapshot.split(':').map(Number);
  return { canGoBack: index > 0, canGoForward: index < length - 1 };
}
```

`canGoForward` рахується так, бо `RouterHistory` має `canGoBack()`, але не має `canGoForward()`: `length` — це `window.history.length`, а `__TSR_index` — позиція поточного запису в ньому. Якщо ручна перевірка покаже, що `length` бреше (наприклад, через записи, створені до завантаження застосунку), запасний варіант — рахувати найбільший бачений індекс у тій самій підписці й порівнювати з ним; міняти інтерфейс хука для цього не доведеться.

- [ ] **Крок 4: Написати `WindowChrome`**

```tsx
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons';
import { Button, Typography } from 'antd';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { navigationItems, selectedNavigationKey } from '../navigation-items';
import { useHistoryPosition } from './use-history-position';
import styles from './WindowChrome.module.css';

export function WindowChrome() {
  const router = useRouter();
  const { canGoBack, canGoForward } = useHistoryPosition();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const screenLabel = useRouterState({ select: (state) => state.matches.at(-1)?.staticData.screenLabel });
  const sectionKey = useRouterState({ select: (state) => state.matches.at(-1)?.staticData.sectionKey });

  const sectionLabel =
    navigationItems.find((item) => item.key === selectedNavigationKey(pathname, sectionKey))?.label ?? '';

  return (
    <div className={styles.chrome}>
      <nav className={styles.controls} aria-label="Навігація історією">
        <Button
          type="text"
          size="small"
          aria-label="Назад по історії"
          disabled={!canGoBack}
          icon={<ArrowLeftOutlined aria-hidden="true" />}
          onClick={() => router.history.back()}
        />
        <Button
          type="text"
          size="small"
          aria-label="Вперед по історії"
          disabled={!canGoForward}
          icon={<ArrowRightOutlined aria-hidden="true" />}
          onClick={() => router.history.forward()}
        />
      </nav>
      <Typography.Text type="secondary" className={styles.location} ellipsis>
        {screenLabel === undefined ? sectionLabel : `${sectionLabel} · ${screenLabel}`}
      </Typography.Text>
    </div>
  );
}
```

Напис **не** посилання: єдина осмислена ціль у ньому — батьківський розділ, куди вже веде стрілка заголовка, а два контроли на одну дію цей репозиторій уже одного разу прибирав (рішення 54).

- [ ] **Крок 5: Написати `WindowChrome.module.css`**

```css
.chrome {
  display: flex;
  align-items: center;
  gap: 12px;
  height: env(titlebar-area-height, 44px);
  min-height: 44px;
  padding-inline: 12px;
  flex: none;
  -webkit-app-region: drag;
  user-select: none;
}

/* Кнопки мусять лишитись клікабельними всередині зони перетягування вікна. */
.controls {
  display: flex;
  gap: 2px;
  -webkit-app-region: no-drag;
}

.location {
  min-width: 0;
  max-width: min(560px, 50%);
}
```

Група стоїть **зліва** й не розтягується: на macOS кнопки вікна лежать над сайдбаром (`hiddenInset`), на Windows і Linux `titleBarOverlay` кладе їх у правий край вікна, тож лівий край робочої області вільний в обох випадках. Решта смуги лишається зоною перетягування.

- [ ] **Крок 6: Підключити в `ApplicationShell`**

Замінити `<div className={styles.contentChrome} aria-hidden="true" />` на `<WindowChrome />`; імпорти `navigationItems` і `selectedNavigationKey` — з `../navigation-items`; підсвітку меню перевести на оголошений розділ:

```tsx
  const sectionKey = useRouterState({ select: (state) => state.matches.at(-1)?.staticData.sectionKey });
  const selectedKey = selectedNavigationKey(pathname, sectionKey);
```

`ApplicationShell.module.css`: у спареному правилі лишити тільки `.sidebarChrome` — геометрію другої смуги тепер тримає `WindowChrome.module.css`.

- [ ] **Крок 7: Оголосити мітки маршрутів**

| Файл | Маршрут | `staticData` |
| --- | --- | --- |
| `inventory/routes.tsx` | `/inventory/new` | `{ screenLabel: 'Створення' }` |
| | `/inventory/$inventoryId` | `{ screenLabel: 'Картка' }` |
| `operations/routes.tsx` | `/operations/new` | `{ screenLabel: 'Створення' }` |
| | `/operations/$operationId` | `{ screenLabel: 'Картка' }` |
| | `/operations/$operationId/edit` | `{ screenLabel: 'Редагування' }` |
| `documents/routes.tsx` | `/documents/new` | `{ screenLabel: 'Створення' }` |
| | `/documents/$documentId` | `{ screenLabel: 'Картка' }` |
| `document-types/routes.tsx` | `/document-types/$documentTypeId` | `{ screenLabel: 'Тип документа', sectionKey: 'settings' }` |

Кореневі маршрути розділів (`/`, `/inventory`, `/operations`, `/documents`, `/settings`, `/data`) `staticData` **не** отримують: їх називає пункт меню, і другий екземпляр тієї самої назви розійшовся б із першим при перейменуванні.

- [ ] **Крок 8: Записати §6e у `docs/rules/renderer.md`**

Вставити одразу після §6d:

```markdown
## 6e. The window chrome belongs to the composition root

The 44 px strip above the working area is not decoration and not a screen's to use. `renderer/app/WindowChrome` owns it, and only the composition root renders it. It carries exactly two things: the two history arrows (back and forward through the routes the user actually visited) and a non-clickable line saying where they are — the menu section, plus the current route's own `screenLabel` when the route is not that section's root.

- **History lives here, the parent list lives in the page header (§6).** The two answer different questions — "take me back to where I was" and "take me up to the list" — and giving each its own control is what makes either predictable.
- **The position line is not a breadcrumb trail and gains no links.** The nesting is two levels deep and its only clickable target would be the section, which the header arrow already reaches; a second control for one action is the defect this codebase removed once already.
- **A route declares its own label** in `staticData` (`screenLabel`, and `sectionKey` where the path does not reveal the section). No feature imports `WindowChrome`, and no lookup table in the shell maps paths to names.
- **Both window control regions stay clear.** The strip is a drag region; only the arrows opt out with `-webkit-app-region: no-drag`. The group stays left-aligned, because the platform puts its own window buttons over the sidebar (macOS) or in the right edge (Windows, Linux).
```

- [ ] **Крок 9: Гейт і комміт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src docs/rules/renderer.md
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: give the window strip history navigation and the current position

The customised title bar freed 44px that did nothing but drag the
window. It now carries the two history arrows and says where the user
is, which is what let the header arrow become a declared route instead
of a guess about where they came from. A route that is not a section
root declares its own label, and the document type card finally declares
the section it belongs to — the menu used to highlight Головна there.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

### Task 6: Документація

**Files:**
- Modify: `docs/spec.md` (§8, останній абзац преамбули), `docs/architecture.md` (§5.1 — три підрозділи), `docs/status.md` (§1, §3), `docs/superpowers/specs/2026-09-09-page-layout-design.md` (три уточнення)
- Test: немає

`docs/rules/renderer.md` цією задачею вже не змінюється: §6d написано в Task 1, §6e — у Task 5, абзац §6 переписано в Task 4. Кожне правило приїхало разом із кодом, який його виконує.

- [ ] **Крок 1: Уточнити `docs/spec.md` §8**

Замінити останній абзац преамбули §8:

```
**Екран, на який потрапляють, заглиблюючись зі списку — картка запису, створення нового запису, — має кнопку «Назад» до свого батьківського списку.** Список і головна екрани цієї кнопки не мають: їм немає куди повертатися.
```

на:

```
**Екран, на який потрапляють, заглиблюючись зі списку — картка запису, створення нового запису, — має кнопку «Назад» до свого батьківського списку.** Вона веде саме на цей список, а не на попередній екран: одна кнопка — один передбачуваний наслідок, і він видно з назви екрана, на якому користувач стоїть. Список і головна екрани цієї кнопки не мають: їм немає куди повертатися.

**Повернення по історії — окремий контрол, спільний для всього застосунку.** Верхня смуга вікна показує дві стрілки — назад і вперед по вже пройдених екранах — і називає поточне місце: розділ, а для екрана, що не є коренем розділу, ще й назву самого екрана. Стрілка історії повертає список таким, яким користувач його залишив, разом із застосованими фільтрами, пошуком і сторінкою; кнопка «Назад» у заголовку відкриває список наново. Два різні наміри мають два різні контроли, і жоден із них не змінює даних.
```

Це єдина правка спеки в усьому плані: решта зрізу — вигляд, а вигляд спека не описує.

- [ ] **Крок 2: Дописати `docs/architecture.md` §5.1**

Три підрозділи в кінець §5.1 (після «Глухий кут поля й непридатний екран — різні речі»), у наявному стилі «що ухвалено, чому саме так, що відкинуто»:

- **«Один `Page` на всі екрани, і його рендерить сам маршрут»** — чому не постійна шапка в `ApplicationShell` із реєстрацією метаданих через контекст: дочірній екран мусив би синхронізувати заголовок, підзаголовок і дії зі станом предка, що дає кадр зі старими метаданими на кожному переході, cleanup і зберігання React-вузлів із замиканнями в ширшому стані; виграшу в продуктивності немає, бо `Outlet` однаково перерендерює маршрутний компонент. Що ухвалено натомість: слоти пропсами, `useId` для звʼязку `aria-labelledby`, тіло без власної сітки.
- **«Стрілка заголовка веде на маршрут, історія живе у смузі вікна»** — два наміри, два контроли; чому `history.back()` у заголовку був непередбачуваним; яку ціну (втрату фільтрів списку) прийнято й чим вона покрита; чому окремий стор «останні параметри списку» відхилено (другий власник стану, яким володіє маршрут, §1 правил рендерера).
- **«Позиція у смузі вікна — розділ меню плюс мітка маршруту»** — чому не breadcrumbs (два рівні вкладеності, єдиний клікабельний сегмент дублював би стрілку заголовка — той самий дефект, що прибрало рішення 54); чому напис не показує імені сутності (воно вже стоїть заголовком нижче, а другий екземпляр розійшовся б із першим); чому мітку оголошує маршрут, а не таблиця відповідностей в оболонці.

- [ ] **Крок 3: Оновити `docs/status.md`**

§1, у кінець абзацу — одне речення: усі чотирнадцять екранів тепер починаються однаковою шапкою спільного `Page`, стрілка повернення веде на названий батьківський список, а смуга вікна несе навігацію історією й поточну позицію.

§3, нова таблиця-рядок після «§8 Наскрізні посилання»:

```
| §8 Шапка екранів і навігація оболонки | Готово. Один `Page` (`renderer/lib/components/Page`) на всі 14 маршрутних екранів: `<section>` з `aria-labelledby`, заголовок рівня 3 з нульовим margin, підзаголовок, стрілка повернення й ряд дій рівня сторінки; межа «дія над предметом екрана — у шапку, керування вмістом — у тіло» записана в `docs/rules/renderer.md` §6d. Стрілка заголовка веде на названий батьківський маршрут, а не по історії (§8 спеки); повернення по історії та поточна позиція живуть у 44-піксельній смузі вікна (`renderer/app/WindowChrome`, §6e правил). `PageTitle` і `BackButton` прибрані. Верхній відступ робочої області 32px → 8px. Заразом виправлено підсвітку меню на картці типу документа: маршрут оголошує свій розділ у `staticData`, а не вгадується зі шляху |
```

Оновити також перший рядок файлу («Звірка з кодом: 2026-09-09») на дату виконання.

§5 чек-ліста цей зріз **не** торкається: він не є пунктом спеки, а редизайном поза чек-лістом — як і прохід «картки → таблиці». Пункти 13 і 14 лишаються наступними.

- [ ] **Крок 4: Внести три уточнення в дизайн-спеку зрізу**

`docs/superpowers/specs/2026-09-09-page-layout-design.md`:

1. Розділ «Публічний API»: у типі `PageProps` додати `backSearch`; у реченні «`backTo` передається на наявний `BackButton`, який зберігає поточну поведінку history/fallback» замінити другу половину на: ведe на названий маршрут завжди, без звернення до історії; `BackButton` прибрано, бо в нього не лишилось ролі.
2. Розділ «Межі», перелік «Не входять»: рядок `breadcrumbs` замінити на «breadcrumbs (клікабельні сегменти); навігація історією у смузі вікна натомість входить — див. план від 10.09.2026».
3. Розділ «Міграція сторінок», підрозділ «Create/edit/card сторінки»: дописати, що картка типу документа повертається на `/settings` з вкладкою `document-types`.

- [ ] **Крок 5: Перевірити, що документація не бреше**

```bash
grep -rn "PageTitle\|BackButton" docs/ | grep -v superpowers/plans
grep -rn "history.back\|fallbackTo" src/ docs/
grep -n "6d\|6e" docs/rules/renderer.md
```

Очікується: жодної згадки прибраних компонентів як чинних; `history.back()` лишається рівно в одному місці — `WindowChrome`; §6d і §6e на місці.

- [ ] **Крок 6: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add docs
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
docs: record the page shell and the split between the two back arrows

The specification gains the one behavioural change this redesign makes:
the header arrow names its parent list, and history moves to a control
of its own in the window strip. Architecture carries why the shell is
rendered by the route rather than held in context, and why the position
line is not a breadcrumb trail.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01UWCAUuijamnyUxSjwS1ffk
MSG
```

---

## Ризики

- **Розтікання пропсів якоря в `Button`.** `useLinkProps` віддає `ComponentPropsWithRef<'a'>`, і `Button` Ant Design 6 може типізувати `href` вужче. Запасний варіант описано в Task 1, крок 2; обирати його лише після реальної помилки типів.
- **`canGoForward` рахується, а не питається.** `RouterHistory` не має такого методу, тож формула спирається на `window.history.length`. Перевіряти вручну: перейти вперед-назад-вперед і переконатися, що стрілка вимикається саме там, де більше нема куди йти. Запасний варіант — рахувати найбільший бачений індекс (Task 5, крок 3).
- **Подвійні відступи.** `Page` дає один `gap: 16px` між шапкою й тілом. Локальні `marginBottom: '1rem'` біля перших елементів тіла (картка майна) після цього дублюють його — прибирати тільки там, де дублюють, а не скрізь.
- **Ранні `return` під час завантаження.** Якщо гілка `isLoading` лишиться поза `Page`, консистентність знову залежатиме від стану запиту — рівно та вада, яку зріз лікує. Виняток один і названий: `HomePage` зі своїм скелетом.
- **Розповзання API `Page`.** Нові пропси не додаються наперед. Якщо одному екрану потрібне унікальне компонування всередині тіла — воно лишається в цьому екрані, а не стає сьомим пропсом.
- **Смуга вікна на не-macOS.** `titleBarOverlay` кладе кнопки вікна в правий край; ліва група стрілок із ними не перетинається, але перевірити це можна лише на Windows/Linux-складанні. На macOS перевіряти інше: що смуга й далі перетягує вікно всюди, крім самих стрілок.

## Після виконання

1. Ручний прохід усіма чотирнадцятьма маршрутами поспіль, з одним питанням на кожному: чи заголовок стоїть на тій самій висоті, що й на попередньому. Окремо — вузьке вікно (1024px): чи дії переносяться під заголовок, а не обрізаються.
2. Перевірити обидві стрілки на сценарії, заради якого зріз і робився: головна → журнал операцій із фільтром → картка операції → картка майна. Стрілка заголовка на картці майна веде в список майна; стрілка історії у смузі — назад у картку операції, і далі в журнал із його фільтрами.
3. Попросити користувача прогнати `pnpm test` на Mac — бекенд-набір має лишитись зеленим (зріз його не торкався, але гейт є гейт).
4. Видалити руками теку `_to_delete/` — у ній лежать `PageTitle/`, `BackButton/` і тимчасовий файл-проба типів, створений під час планування.
5. Видалити цей файл (`docs/superpowers/plans/README.md`: виконаний план не накопичується).
6. Наступний пункт чек-ліста — **13. Міграційний скрипт Excel**; він потребує власного брейнштормінгу.
