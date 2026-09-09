# Онбординг у рендерері (12b) — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Показати похідний прогрес налаштування на головній і дати інтерфейсу два компоненти інформативності з записаним правилом, де їх ставити, щоб порожня стартова база не була глухим кутом.

**Architecture:** Зріз чисто рендерерний: жодного каналу IPC, жодного use case, жодної правки схеми. `HomeDashboardDto.setupProgress` уже їде каналом головної з 12a — лишається його показати. Два листові компоненти лягають у `renderer/lib/components` поряд із наявними `EmptyState`/`AlertState`, правило їх розміщення — в `docs/rules/renderer.md`, а сам чек-ліст — компонент фічі `home`, бо він знає українську копію кроків і маршрути налаштувань.

**Tech Stack:** React 19, Ant Design 6, TanStack Router і Query, CSS Modules. Без нових залежностей.

**Spec:** `docs/superpowers/specs/2026-09-09-onboarding-12-design.md` (рішення 98, 99, 102, 103)

**Стан на старті:** 12a злито в `main` (коміт `62a422b`). `resolveSetupProgress` віддає чотири кроки в порядку `statuses` → `document-types` → `operation-types` → `locations`; `SetupProgressDto`, `SetupStepDto` і `SetupStepId` уже оголошені і в `src/application/use-cases/home/setup-progress.ts`, і дзеркально в `src/shared/contracts.ts`, звідки їх читає рендерер. `src/renderer/lib/components/InfoHint/` існує **порожньою текою** — її й наповнює Task 1.

## Global Constraints

- **Зона рендерера.** Усі файли коду цього плану лежать у `src/features` і `src/renderer`. Перед першою правкою прочитати `docs/rules/renderer.md` — `CLAUDE.md` вимагає це явно.
- **Тестів немає й не буде.** `docs/rules/renderer.md` §9 забороняє renderer-, DOM-, snapshot- і E2E-тести. Перевірка зрізу — `pnpm typecheck`, `pnpm lint` і ручний прохід. Це не послаблення TDD, а чинна політика проєкту: правила, які варто тестувати, живуть у бекенді, і `resolveSetupProgress` уже покритий `tests/unit/setup-progress.test.ts` з 12a.
- **Гейт.** З Cowork-сесії через міст: `./node_modules/.bin/tsc --noEmit` і `./node_modules/.bin/eslint --ext .ts,.tsx .`. `pnpm` немає в PATH мостової VM. `pnpm test` (бекенд-набір, має лишитись зеленим) запускає користувач на своєму Mac.
- **Git через міст.** `git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG' ... MSG`.
- **Стилі.** `docs/rules/renderer.md` §6a, порядок власників: тема → проп Ant Design → колокейтний CSS-модуль → глобальний `app.css`. Жодного селектора на `.ant-*`, жодного кольору літералом там, де токен уже ним володіє (читати як `var(--ant-color-…)`, як це робить `HomePage.module.css`).
- **Доступність.** §10: у кожного інтерактивного контрола українська доступна назва; іконка без тексту несе `aria-label`; декоративна — `aria-hidden="true"`. Перехід на інший екран — `Link`, ніколи `div` з `onClick`.
- **Копія українською живе поруч із фічею-власницею** (§6). Глобального файлу рядків немає й не буде.
- **Комміт-трейлер.** Кожен комміт закінчується:

```
Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
```

## Структура файлів

**Створюються:**

- `src/renderer/lib/components/InfoHint/InfoHint.tsx` + `index.ts` — іконка з підказкою на наведення. Одне поняття, одне речення.
- `src/renderer/lib/components/GuidanceAlert/GuidanceAlert.tsx` + `index.ts` — інформаційний рядок, що пояснює стан екрана й може нести дію.
- `src/features/home/ui/SetupChecklist/SetupChecklist.tsx` + `SetupChecklist.module.css` + `index.ts` — блок чек-ліста.

**Змінюються:**

- `src/renderer/lib/components/index.ts` — два реекспорти.
- `docs/rules/renderer.md` — новий §6c з правилом розміщення.
- `src/features/home/pages/HomePage/HomePage.tsx` — монтування чек-ліста.
- `src/features/references/api/reference-api.ts` — `useDeactivateReference` не інвалідує головну (дефект, знайдений при плануванні).
- `src/features/references/lib/reference-copy.ts` + `ui/ReferenceSection/ReferenceSection.tsx` — поле `hint` і його показ.
- `src/features/operation-types/ui/OperationTypeSection/OperationTypeSection.tsx`, `src/features/document-types/ui/DocumentTypeSection/DocumentTypeSection.tsx` — підказки заголовків.
- `src/features/document-types/ui/DocumentTypeMovementSwitch/`, `DocumentTypeStatusRoute/` — підказки заголовків карток.
- `src/features/data/ui/IntegrityReportSection/`, `FreshDatabaseSection/` — підказки заголовків карток.
- `src/features/operations/ui/OperationForm/OperationForm.tsx` — підказки «Рух майна» і «Провести операцію».
- `src/features/inventory/ui/InventoryCreateForm/InventoryCreateForm.tsx` — підказка розвилки входу.
- `src/features/inventory/ui/InitialBalanceFields/InitialBalanceFields.tsx`, `src/features/documents/ui/BasisDocumentSelect/BasisDocumentSelect.tsx` — глухі кути (лишаються інлайновими, див. Task 3).
- `src/features/documents/ui/DocumentCreateForm/DocumentCreateForm.tsx` — глухий кут порожнього переліку типів.
- `src/features/settings/pages/SettingsPage/SettingsPage.tsx` — наявний `Alert type="info"` стає `GuidanceAlert`.
- `docs/architecture.md`, `docs/status.md`.

**Не чіпаються:** бекенд цілком, `src/shared/*`, канали IPC, `src/renderer/app/*`.

## Виправлення спеки, знайдене при плануванні

Спека (розділ «Рендерер: розстановка підказок») каже перевести `InitialBalanceFields` і `BasisDocumentSelect` на `GuidanceAlert`. Це суперечить самому правилу з рішення 99 — «не більше одного `GuidanceAlert` на екран, тільки вгорі». Ці два місця не є станом екрана: форма працює, непридатне лише одне поле, і пояснення має стояти під тим полем, куди дивиться користувач, а не банером угорі.

Три місця не однакові, і зводити їх до одного вигляду було помилкою:

- `DocumentCreateForm` без жодного типу документа — **форма непридатна цілком**, показувати нема чого → `GuidanceAlert`;
- `InitialBalanceFields` і `BasisDocumentSelect` — **одне поле з наявних** не має чого запропонувати → інлайновий `Typography.Text` із `Link`, як зараз.

Task 3 реалізує саме це; Task 5 виправляє спеку. Правило з рішення 99 лишається чинним без змін.

---

### Task 1: `InfoHint`, `GuidanceAlert` і правило їх розміщення

**Files:**
- Create: `src/renderer/lib/components/InfoHint/InfoHint.tsx`, `src/renderer/lib/components/InfoHint/index.ts`, `src/renderer/lib/components/GuidanceAlert/GuidanceAlert.tsx`, `src/renderer/lib/components/GuidanceAlert/index.ts`
- Modify: `src/renderer/lib/components/index.ts`, `docs/rules/renderer.md`
- Test: немає (renderer.md §9)

**Interfaces:**
- Consumes: нічого.
- Produces:
  - `InfoHint({ text }: { readonly text: string })`
  - `GuidanceAlert({ title, action }: { readonly title: string; readonly action?: ReactNode })`
  - Обидва — з `../../renderer/lib/components` (барель `index.ts`), як `EmptyState` і `AlertState`.

Правило пишеться **в цій задачі, до розстановки**, а не після: інакше розстановка визначить правило заднім числом, і межа «де неочевидно» стане описом того, що вже зроблено.

- [ ] **Крок 1: Написати `InfoHint`**

`src/renderer/lib/components/InfoHint/InfoHint.tsx`:

```tsx
import { Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';

type InfoHintProps = {
  readonly text: string;
};

/**
 * Пояснення одного поняття поруч із міткою поля або заголовком секції. Не
 * обгортка заради перейменування (§6): фіксує один вигляд підказки на весь
 * застосунок і робить іконку доступною з клавіатури — інакше кожне місце
 * вирішувало б це саме й по-різному. Де її дозволено ставити — §6c.
 */
export function InfoHint({ text }: InfoHintProps) {
  return (
    <Tooltip title={text}>
      {/* Іконка несе зміст, тому не aria-hidden (§10): підказка доступна і мишею,
          і з клавіатури, і зчитувачем екрана — тим самим текстом. */}
      <InfoCircleOutlined
        tabIndex={0}
        aria-label={text}
        style={{ color: 'var(--ant-color-text-tertiary)' }}
      />
    </Tooltip>
  );
}
```

`src/renderer/lib/components/InfoHint/index.ts`:

```ts
export * from './InfoHint';
```

- [ ] **Крок 2: Написати `GuidanceAlert`**

`src/renderer/lib/components/GuidanceAlert/GuidanceAlert.tsx`:

```tsx
import { Alert } from 'antd';
import type { ReactNode } from 'react';

type GuidanceAlertProps = {
  readonly title: string;
  readonly action?: ReactNode;
};

/**
 * Пояснення стану цілого екрана або секції, з дією, якщо стан має вихід.
 * Той самий рід компонента, що вже наявний `AlertState` (помилка): фіксує
 * один вигляд пояснювального рядка, тому це повторювана композиція, а не
 * перейменування `Alert` (§6). Межа з `InfoHint`: одне речення про одне
 * поняття — підказка; більше речення або потрібна дія — цей компонент.
 */
export function GuidanceAlert({ title, action }: GuidanceAlertProps) {
  return <Alert type="info" showIcon title={title} action={action} />;
}
```

`src/renderer/lib/components/GuidanceAlert/index.ts`:

```ts
export * from './GuidanceAlert';
```

- [ ] **Крок 3: Додати реекспорти**

`src/renderer/lib/components/index.ts` — дописати два рядки після `export * from './EmptyState';`:

```ts
export * from './InfoHint';
export * from './GuidanceAlert';
```

- [ ] **Крок 4: Записати правило в `docs/rules/renderer.md`**

Вставити новий розділ **між** `## 6b. List screens: search, filters, applied state` і `## 7. React 19 in this project`:

```markdown
## 6c. Explaining a screen: hints and guidance

Two shared components in `renderer/lib/components` carry every explanation the interface offers, and the boundary between them is the size of what is being explained: **one sentence about one concept is an `InfoHint`; more than a sentence, or an explanation that needs an action, is a `GuidanceAlert`.**

- **`InfoHint`** (`src/renderer/lib/components/InfoHint/`) — an information icon next to a field label or a section heading, showing one sentence on hover or focus. Props: `text`.
- **`GuidanceAlert`** (`src/renderer/lib/components/GuidanceAlert/`) — an information row that explains the state of a screen or a section and may carry a link. Props: `title`, `action`.

**An `InfoHint` is allowed only where at least one of these holds:**

1. **The consequence is irreversible or invisible at the moment of choosing.** A movement primitive is fixed when the operation type is created; deactivation has no undo; "causes movement" changes what posting is allowed to do.
2. **The term is not everyday and the surrounding text does not explain it** — "маршрут статусів", "завершальний статус", "аркуш", "книга обліку" against "журнал реєстрації".
3. **The field governs another screen's behaviour.** Whether an operation type requires a basis document decides what the operation wizard will offer.

**Never** next to a field whose label already says everything (Назва, Дата, Кількість); never repeating the text of an error message; never instead of a proper label.

**Quantities are part of the rule.** At most one `InfoHint` per section, and at most one `GuidanceAlert` per screen, always at the top of it, always carrying an action. A hint that appears everywhere stops meaning "this part is not obvious", which is the only thing it is for.

**A dead end in one field is not a screen state.** When a single field has nothing to offer — an empty allowlist, no active types — the explanation is inline `Typography.Text` with a `Link`, under that field, where the user is already looking. `GuidanceAlert` is for a screen that cannot be used at all, and it stands above everything else on it.
```

- [ ] **Крок 5: Прогнати гейт**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Очікується: чисто, з двома давніми попередженнями (невикористаний `Flex` в `InventoryDetailsFields.tsx`, `no-non-null-assertion` в `operation-api.ts`). Обидва нові компоненти поки без споживачів — це очікувано: Task 2–4 їх споживають, і зріз не вважається виконаним, доки жоден із них не лишився без ужитку.

- [ ] **Крок 6: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/renderer/lib/components docs/rules/renderer.md
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: add InfoHint and GuidanceAlert with a written placement rule

One sentence about one concept is a hint; more than a sentence, or an
explanation that needs an action, is a guidance row. The rule lands in
renderer.md before the hints themselves, so the placements answer to the
rule rather than the rule describing whatever was placed.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 2: Чек-ліст налаштування на головній

**Files:**
- Create: `src/features/home/ui/SetupChecklist/SetupChecklist.tsx`, `SetupChecklist.module.css`, `index.ts`
- Modify: `src/features/home/pages/HomePage/HomePage.tsx`, `src/features/references/api/reference-api.ts`
- Test: немає (renderer.md §9)

**Interfaces:**
- Consumes: `GuidanceAlert` не потрібен; `SetupProgressDto`, `SetupStepId` з `src/shared/contracts` (уже є з 12a).
- Produces: `SetupChecklist({ progress }: { readonly progress: SetupProgressDto })` — компонент фічі `home`, не експортується з `features/home/index.ts` (його монтує лише власна сторінка).

- [ ] **Крок 1: Написати компонент**

`src/features/home/ui/SetupChecklist/SetupChecklist.tsx`:

```tsx
import { Flex, Typography } from 'antd';
import { CheckCircleFilled, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import type { SetupProgressDto, SetupStepId } from '../../../../shared/contracts';
import styles from './SetupChecklist.module.css';

type SetupStepCopy = {
  readonly title: string;
  readonly hint: string;
  // Літерали збігаються з вкладками `/settings`; TanStack Router типізує `search`
  // із самого маршруту, тому тип вкладки не імпортується з фічі `settings`
  // (§3a: жодних глибоких імпортів між фічами).
  readonly tab: 'statuses' | 'document-types' | 'operation-types' | 'locations';
};

// Порядок кроків задає бекенд (`resolveSetupProgress`) — тут лише копія до
// кожного з них. Українська копія живе поруч із фічею, що показує екран (§6).
const stepCopy: Readonly<Record<SetupStepId, SetupStepCopy>> = {
  statuses: {
    title: 'Заведіть статуси документів',
    hint: 'Кроки, якими проходить документ: оформлено, передано, закрито — назви ваші.',
    tab: 'statuses',
  },
  'document-types': {
    title: 'Створіть типи документів',
    hint: 'Кожен тип має власний маршрут статусів, тому статуси заводяться першими.',
    tab: 'document-types',
  },
  'operation-types': {
    title: 'Створіть типи операцій',
    hint: 'Тип операції визначає напрям руху й те, який документ буде підставою.',
    tab: 'operation-types',
  },
  locations: {
    title: 'Додайте місця зберігання',
    hint: 'Залишок завжди лежить у якомусь місці — без жодного місця операція неможлива.',
    tab: 'locations',
  },
};

type SetupChecklistProps = {
  readonly progress: SetupProgressDto;
};

export function SetupChecklist({ progress }: SetupChecklistProps) {
  const remaining = progress.steps.filter((step) => !step.done).length;

  return (
    <section aria-labelledby="setup-checklist-title" className={styles.checklist}>
      <div className={styles.heading}>
        <Typography.Title id="setup-checklist-title" level={4} className={styles.title}>
          Налаштуйте облік
        </Typography.Title>
        <Typography.Text type="secondary">
          Застосунок не постачає готових типів і статусів — заведіть свої.
          Лишилось кроків: {remaining} із {progress.steps.length}.
        </Typography.Text>
      </div>

      <ol className={styles.steps}>
        {progress.steps.map((step) => {
          const copy = stepCopy[step.id];
          return (
            <li key={step.id} className={styles.step}>
              <span className={styles.marker} aria-hidden="true">
                {step.done ? <CheckCircleFilled className={styles.doneIcon} /> : null}
              </span>
              <Flex vertical gap={2} className={styles.stepBody}>
                <Flex align="center" gap="small" wrap>
                  <Typography.Text delete={step.done} strong={!step.done}>
                    {copy.title}
                  </Typography.Text>
                  {step.done ? <Typography.Text type="success">Готово</Typography.Text> : null}
                </Flex>
                <Typography.Text type="secondary">{copy.hint}</Typography.Text>
              </Flex>
              {step.done ? null : (
                <Link to="/settings" search={{ tab: copy.tab }} className={styles.stepAction}>
                  Перейти <RightOutlined aria-hidden="true" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
```

`src/features/home/ui/SetupChecklist/index.ts`:

```ts
export * from './SetupChecklist';
```

- [ ] **Крок 2: Написати колокейтний CSS-модуль**

`src/features/home/ui/SetupChecklist/SetupChecklist.module.css` — лише розкладка, кольори з токенів (§6a):

```css
.checklist {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  background: color-mix(in srgb, var(--ant-color-primary) 5%, var(--ant-color-bg-container));
  border: 1px solid var(--ant-color-primary-border);
  border-radius: var(--ant-border-radius-lg);
}

.heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.title {
  margin: 0;
}

.steps {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  counter-reset: setup-step;
}

.step {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  counter-increment: setup-step;
}

.marker {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  font-variant-numeric: tabular-nums;
  border: 1px solid var(--ant-color-border);
  border-radius: 50%;
}

.marker:empty::before {
  content: counter(setup-step);
}

.doneIcon {
  color: var(--ant-color-success);
}

.stepBody {
  min-width: 0;
  flex: 1;
}

.stepAction {
  flex: none;
  align-self: center;
}
```

- [ ] **Крок 3: Змонтувати на головній**

`src/features/home/pages/HomePage/HomePage.tsx`:

імпорт поруч із наявним `HomeDashboardSkeleton`:

```tsx
import { SetupChecklist } from '../../ui/SetupChecklist';
```

у JSX — одразу після `</header>`, **перед** попередженнями про залишки й перед `styles.kpiStrip`:

```tsx
    {!dashboard.setupProgress.complete && (
      <SetupChecklist progress={dashboard.setupProgress} />
    )}
```

Чек-ліст стоїть першим саме тому, що пояснює нулі нижче. Решта екрана не ховається — `docs/spec.md` §8.7 прямо забороняє прибирати розділи через порожні дані.

- [ ] **Крок 4: Виправити інвалідацію при деактивації довідника**

Дефект, знайдений при плануванні: `useCreateReference` інвалідує головну для `LOCATION`/`RESPONSIBLE_PERSON`/`STATUS`, а `useDeactivateReference` — ні. Деактивація останнього активного статусу чи місця лишала б чек-ліст із виконаним кроком, який уже не виконаний. `useDeactivateOperationType` і `useDeactivateDocumentType` інвалідують коректно — правити треба лише довідники.

`src/features/references/api/reference-api.ts`, `useDeactivateReference`, `onSuccess`:

```ts
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: referenceKeys.list(kind) });
      // Дзеркально до `useCreateReference`: три з пʼяти видів входять у прогрес
      // налаштування на головній, тож зникнення останнього активного запису має
      // повертати крок у невиконані.
      if (kind === 'LOCATION' || kind === 'RESPONSIBLE_PERSON' || kind === 'STATUS') {
        void invalidateHome(queryClient);
      }
    },
```

- [ ] **Крок 5: Прогнати гейт і перевірити вручну**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Ручний прохід (`pnpm start` на Mac, свіжа база через «Нова база» на `/data`):
1. Головна показує чек-ліст із чотирма невиконаними кроками над KPI; KPI, розподіли й переліки на місці з нулями.
2. «Перейти» на кроці «Статуси» відкриває `/settings?tab=statuses`.
3. Створити статус → повернутись на головну → крок закреслений, лишилось три.
4. Пройти всі чотири → блок зник.
5. Деактивувати єдине місце зберігання → повернутись на головну → блок повернувся з невиконаним кроком «Місця зберігання».
6. `/data` → «Нова база» → після перезапуску блок знову з чотирма кроками.

- [ ] **Крок 6: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/features/home src/features/references/api/reference-api.ts
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: show the accounting setup checklist on the home screen

The steps and their order come from the backend; the screen adds the
Ukrainian copy and a link into the settings tab that closes each one. The
block disappears once every step is done and returns on its own after the
working database is replaced. Deactivating the last location or status
now invalidates the dashboard too, which create already did.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 3: Глухі кути порожньої конфігурації

**Files:**
- Modify: `src/features/documents/ui/DocumentCreateForm/DocumentCreateForm.tsx`, `src/features/settings/pages/SettingsPage/SettingsPage.tsx`
- Test: немає (renderer.md §9)

**Interfaces:**
- Consumes: `GuidanceAlert` (Task 1).
- Produces: нічого для інших задач.

`InitialBalanceFields` і `BasisDocumentSelect` у цій задачі **не змінюються** — див. «Виправлення спеки, знайдене при плануванні» на початку плану. Їхні інлайнові пояснення під полем уже правильні за формою; Task 5 приводить спеку до цього.

- [ ] **Крок 1: Закрити глухий кут форми створення документа**

`src/features/documents/ui/DocumentCreateForm/DocumentCreateForm.tsx` — замінити гілку порожнього переліку типів (зараз це голий `Typography.Text` без жодної дії):

```tsx
  if (availableTypes.length === 0) {
    return <Typography.Text type="secondary">Типів документів ще немає</Typography.Text>;
  }
```

на:

```tsx
  if (availableTypes.length === 0) {
    // Форма непридатна цілком, а не одним полем, тому це стан екрана (§6c).
    // Тип документа не заводиться модалкою звідси: він володіє обовʼязковими
    // реквізитами, ознакою руху й маршрутом статусів, тому має власну картку
    // налаштувань (рішення 74, поширене рішенням 103 на третє місце).
    return (
      <GuidanceAlert
        title={
          'Типів документів ще немає. Тип задає обовʼязкові реквізити документа та маршрут ' +
          'його статусів, тому заводиться на екрані налаштувань.'
        }
        action={
          <Link to="/settings" search={{ tab: 'document-types' }}>
            Налаштувати типи документів
          </Link>
        }
      />
    );
  }
```

Додати до імпортів файлу `GuidanceAlert` з `../../../../renderer/lib/components` і `Link` з `@tanstack/react-router`, якщо їх там ще немає. Якщо після заміни `Typography` більше ніде у файлі не вживається — прибрати його з імпорту Ant Design, інакше ESLint дасть третє попередження.

- [ ] **Крок 2: Перевести наявний банер налаштувань на `GuidanceAlert`**

`src/features/settings/pages/SettingsPage/SettingsPage.tsx` уже має рівно такий рядок, зібраний вручну. Замінити:

```tsx
      <Alert
        type="info"
        showIcon
        style={{ marginTop: 16, marginBottom: 16 }}
        title={
          'Тут можна змінювати назви, склад довідників, типи документів і операцій та їхні ' +
          'маршрути. Три примітиви руху та правила залишку тут не редагуються: історичні ' +
          'залишки мають відтворюватися однаково завжди.'
        }
      />
```

на:

```tsx
      <div className={styles.guidance}>
        <GuidanceAlert
          title={
            'Тут можна змінювати назви, склад довідників, типи документів і операцій та їхні ' +
            'маршрути. Три примітиви руху та правила залишку тут не редагуються: історичні ' +
            'залишки мають відтворюватися однаково завжди.'
          }
        />
      </div>
```

`GuidanceAlert` навмисно не має пропа `style`: інакше кожен виклик знову вирішував би вигляд, а компонент існує саме щоб цього не було. Відступи — колокейтним модулем, як вимагає §6a, тому створити `src/features/settings/pages/SettingsPage/SettingsPage.module.css`:

```css
.guidance {
  margin: 16px 0;
}
```

і додати `import styles from './SettingsPage.module.css';`. Прибрати `Alert` з імпорту Ant Design, якщо він більше не вживається у файлі.

- [ ] **Крок 3: Прогнати гейт і перевірити вручну**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Ручний прохід на свіжій базі:
1. `/documents` → «Створити документ» → форма показує інформаційний рядок із посиланням, а не голий сірий текст.
2. Посилання веде на `/settings?tab=document-types`.
3. Завести тип документа (спершу статус — інакше картка типу не дасть маршруту) → повернутись на `/documents/new` → форма звичайна.
4. `/settings` виглядає як раніше: банер на місці, відступи не зʼїхали.

- [ ] **Крок 4: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" \
  add src/features/documents/ui/DocumentCreateForm src/features/settings/pages/SettingsPage
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: give the empty document type list a way out

With no seeded types, a fresh install met a grey sentence and no action
where the document form should be. It now explains why the form is
unusable and links to the settings tab that fixes it. The settings screen
moves its hand-rolled info row onto the shared component.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 4: Розстановка підказок

Тринадцять `InfoHint` у семи файлах-групах, кожен проходить принаймні одну умову §6c. Більше жодної підказки в цьому зрізі не додається: перелік закритий і перевіряється на код-рев'ю проти правила.

**Files:**
- Modify: `src/features/references/lib/reference-copy.ts`, `src/features/references/ui/ReferenceSection/ReferenceSection.tsx`
- Modify: `src/features/operation-types/ui/OperationTypeSection/OperationTypeSection.tsx`, `src/features/document-types/ui/DocumentTypeSection/DocumentTypeSection.tsx`
- Modify: `src/features/document-types/ui/DocumentTypeMovementSwitch/DocumentTypeMovementSwitch.tsx`, `src/features/document-types/ui/DocumentTypeStatusRoute/DocumentTypeStatusRoute.tsx`
- Modify: `src/features/data/ui/IntegrityReportSection/IntegrityReportSection.tsx`, `src/features/data/ui/FreshDatabaseSection/FreshDatabaseSection.tsx`
- Modify: `src/features/operations/ui/OperationForm/OperationForm.tsx`, `src/features/inventory/ui/InventoryCreateForm/InventoryCreateForm.tsx`
- Test: немає (renderer.md §9)

**Interfaces:**
- Consumes: `InfoHint` (Task 1).
- Produces: `ReferenceCopy` дістає обовʼязкове поле `readonly hint: string` — усі пʼять записів `referenceCopy` мають його заповнити, інакше `tsc` відмовить.

- [ ] **Крок 1: Пʼять довідникових вкладок**

`src/features/references/lib/reference-copy.ts` — додати поле до типу, поруч із наявним коментарем про `sectionTitle`:

```ts
  // Підказка заголовка секції (§6c). Пояснює роль довідника в обліку, а не те,
  // як користуватись таблицею: після 12a користувач бачить ці вкладки порожніми
  // і має зрозуміти, що саме сюди вписувати.
  readonly hint: string;
```

І заповнити в усіх пʼятьох записах. Нижче показано лише нове поле кожного запису — решта полів (`tabLabel`, `sectionTitle`, `createLabel`, `renameLabel`, `emptyMessage`, `deactivateConfirm`) лишається дослівно як є:

```ts
  // LOCATION
  hint: 'Місце — обовʼязкова сторона будь-якого руху: залишок завжди лежить у якомусь місці.',
  // RESPONSIBLE_PERSON
  hint: 'Відповідальна особа необовʼязкова: залишок може лежати в місці, не закріплений за людиною.',
  // STATUS
  hint: 'Спільний перелік кроків для всіх документів; порядок і завершальний крок задає маршрут кожного типу.',
  // ACCOUNTING_BOOK
  hint: 'Реквізит картки майна. Назви беріть із ваших паперових книг обліку — вони мають збігатися дослівно.',
  // DOCUMENT_REGISTER
  hint: 'Реквізит документа: назва паперового журналу, у якому документ зареєстровано.',
```

Умова §6c: пункт 2 для всіх пʼяти (терміни довідників не загальновживані, а «книга обліку» проти «журналу реєстрації» — саме та пара, яку плутають), пункт 1 додатково для `LOCATION`.

`src/features/references/ui/ReferenceSection/ReferenceSection.tsx` — заголовок секції (рядки 160–163) обгорнути так, щоб `justify="space-between"` і далі розводив заголовок і кнопку, а підказка трималась заголовка:

```tsx
      <Flex justify="space-between" align="center" style={{ marginBottom: 16 }}>
        <Flex align="center" gap={6}>
          <Typography.Title id={`reference-section-${kind}-title`} level={4} style={{ margin: 0 }}>
            {copy.sectionTitle}
          </Typography.Title>
          <InfoHint text={copy.hint} />
        </Flex>
```

Додати `InfoHint` до наявного імпорту `{ AlertState, LoadingState }` з `../../../../renderer/lib/components`.

- [ ] **Крок 2: Дві вкладки конструкторів типів**

`OperationTypeSection.tsx`, заголовок на рядках 220–223 — та сама обгортка, текст літералом (копія фічі-власниці, не спільна мапа):

```tsx
          <InfoHint text="Примітив руху — надходження, переміщення чи вибуття — обирається при створенні типу й далі незмінний: саме від нього залежить, як операція вплине на залишок." />
```

Умова §6c: пункт 1 (незмінність після створення).

`DocumentTypeSection.tsx`, заголовок на рядках 121–124:

```tsx
          <InfoHint text="Тип документа володіє обовʼязковими реквізитами, ознакою «спричиняє рух майна» й маршрутом статусів, тому налаштовується на власній картці, а не рядком таблиці." />
```

Умова §6c: пункт 2 (пояснює, чому редагування живе не там, де в сусідній вкладці).

- [ ] **Крок 3: Дві картки типу документа**

`DocumentTypeMovementSwitch.tsx` — `<Card title="Рух майна">` стає:

```tsx
    <Card
      title={
        <Flex align="center" gap={6}>
          Рух майна
          <InfoHint text="Позначає, що документ цього типу може бути підставою операції, яка змінює залишки. Заявка, наприклад, ініціює процес, але руху не спричиняє." />
        </Flex>
      }
    >
```

Додати `Flex` до імпорту Ant Design і `InfoHint` з `../../../../renderer/lib/components`. Умова §6c: пункт 1 (ознака змінює правила проведення).

`DocumentTypeStatusRoute.tsx` — `<Card title="Маршрут статусів">` (рядок 115) за тим самим зразком:

```tsx
          <InfoHint text="Порядок, у якому документ цього типу проходить статуси. Рівно один крок позначається завершальним — за ним фільтр списку відрізняє закриті документи від незакритих." />
```

`Flex` у цьому файлі вже імпортовано. Умова §6c: пункти 2 і 3 («завершальний» — не загальновживане слово, і воно керує фільтром іншого екрана).

- [ ] **Крок 4: Дві картки екрана даних**

`IntegrityReportSection.tsx`, `<Card id="integrity" title="Перевірка цілісності">` (рядок 54):

```tsx
          <InfoHint text="Три рівні перевірки: цілість файлу бази, зовнішні ключі й збіг залишків із журналом операцій. Сама перевірка нічого не змінює." />
```

`FreshDatabaseSection.tsx`, `<Card id="fresh-database" title="Нова база">` (рядок 37):

```tsx
          <InfoHint text="Замінює робочу базу порожньою. Поточні дані лишаються тільки в резервній копії, тому копію варто зробити до заміни." />
```

Умова §6c: пункт 1 для обох — «Нова база» незворотна, а «Перевірка цілісності» виглядає так, ніби щось змінює, хоч не змінює. Обидва файли потребують імпорту `Flex` (перевірити наявний) і `InfoHint`.

- [ ] **Крок 5: Майстер операції**

`OperationForm.tsx`, `<Card title="Рух майна" size="small" className={styles.card}>` (рядок 162) — той самий зразок:

```tsx
            <InfoHint text="Які сторони руху потрібні, визначає примітив обраного типу: надходження має лише сторону призначення, вибуття — лише сторону вибуття, переміщення — обидві." />
```

І одна підказка біля пари кнопок (рядки 203 і 210), поруч із «Провести операцію»:

```tsx
          <InfoHint text="Чернетку можна редагувати й видаляти, залишків вона не змінює. Проведена операція змінює залишки й далі незмінна." />
```

Умова §6c: пункт 1 для обох (проведення незворотне; наслідок вибору примітиву невидимий, доки тип не обрано). Це дві різні секції — картка й ряд дій, — тому межа «не більше одного на секцію» не порушена.

- [ ] **Крок 6: Майстер створення майна**

`InventoryCreateForm.tsx`, `<Form.Item label="Як майно потрапляє в облік">` (рядок 87):

```tsx
        <Form.Item
          label={
            <Flex align="center" gap={6}>
              Як майно потрапляє в облік
              <InfoHint text="«Поки лише картка» заводить позицію без залишку. «З початковим залишком» додатково проводить операцію надходження, тому вимагає типу операції та місця зберігання." />
            </Flex>
          }
        >
```

Додати `Flex` до імпорту Ant Design і `InfoHint`. Умова §6c: пункт 3 (вибір визначає, які поля покаже форма далі).

- [ ] **Крок 7: Звірити з правилом**

Перед коммітом перечитати §6c і пройтись переліком: чи кожна з тринадцяти підказок проходить хоч одну з трьох умов; чи немає двох `InfoHint` в одній секції; чи жодна не переказує текст мітки або помилки. Якщо якась не проходить — прибрати її, а не розширювати правило.

- [ ] **Крок 8: Прогнати гейт і перевірити вручну**

```bash
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint --ext .ts,.tsx .
```

Ручний прохід: пройти сім вкладок `/settings`, картку типу документа, `/operations/new`, `/inventory/new`, `/data`; на кожній підказці перевірити, що вона відкривається наведенням **і** фокусом з клавіатури (Tab), і що заголовок від неї не зʼїхав.

- [ ] **Крок 9: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add src/features
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
feat: explain the non-obvious parts of the configuration screens

Thirteen hints, each meeting at least one condition of the placement
rule: an irreversible or invisible consequence, a term the surrounding
text does not explain, or a field that governs another screen. Reference
hints travel in referenceCopy next to the rest of that catalogue's
Ukrainian copy.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

### Task 5: Документація

**Files:**
- Modify: `docs/superpowers/specs/2026-09-09-onboarding-12-design.md` (виправлення, знайдене при плануванні)
- Modify: `docs/architecture.md` (§5.1 — нові підрозділи)
- Modify: `docs/status.md` (§1, §3, §5)
- Test: немає

`docs/spec.md` цією задачею **не змінюється**: §8.7 уже дістав абзац «Порожня конфігурація» в 12a, і жодна вимога спеки цим зрізом не змінюється — 12b лише показує те, що 12a вже вирішив.

- [ ] **Крок 1: Виправити спеку зрізу**

У `docs/superpowers/specs/2026-09-09-onboarding-12-design.md`, розділ «Рендерер: розстановка підказок», замінити останнє речення:

```
Наявні глухі кути `InitialBalanceFields` і `BasisDocumentSelect` (рішення 74) переводяться на `GuidanceAlert`, щоб три однакові за змістом місця виглядали однаково.
```

на:

```
Наявні глухі кути `InitialBalanceFields` і `BasisDocumentSelect` (рішення 74) лишаються інлайновими `Typography.Text` із `Link` під своїм полем: вони не є станом екрана, бо форма далі придатна, а непридатне одне поле з наявних. Переведення їх на `GuidanceAlert` суперечило б власному правилу рішення 99 — «не більше одного на екран, тільки вгорі» — і відсунуло б пояснення від поля, до якого воно належить. `GuidanceAlert` дістає лише `DocumentCreateForm`, де без жодного типу документа форма непридатна цілком.
```

- [ ] **Крок 2: Дописати `docs/architecture.md` §5.1**

Додати три підрозділи в кінець §5.1, у стилі наявних («що ухвалено, чому саме так, що відкинуто»). Аргументи переказуються з рішень 98, 99, 103 спеки — вигадувати нові не треба:

- **«Два компоненти інформативності, а не один»** — рішення 98: межа «одне речення про одне поняття / більше або з дією»; чому один примітив на обидві задачі дав би або банери замість іконок, або нечитні тултипи; чому це не заборонена §6 обгортка (повторювана композиція й доступність, прецедент `AlertState`).
- **«Правило розміщення підказок записане, а не на смак»** — рішення 99: три умови й кількісні межі; чому правило писалось до розстановки, а не після.
- **«Глухий кут поля й непридатний екран — різні речі»** — виправлення з кроку 1: `DocumentCreateForm` проти `InitialBalanceFields`/`BasisDocumentSelect`; чому вигляд у них навмисно різний.

- [ ] **Крок 3: Оновити `docs/status.md`**

§1, останнє речення абзацу — зараз воно каже, що прогрес «на екрані ще не показаний (пункт 12b)». Переписати: прогрес показаний блоком чек-ліста на головній, а неочевидні місця дістали підказки.

§3, рядок «§8.1 Головна» — дописати чек-ліст над KPI, який зникає при повному налаштуванні й повертається після заміни бази.
§3, рядок «§8.7 Порожні стани й глухі кути» — дописати закритий глухий кут `DocumentCreateForm` і межу «поле проти екрана».
§3, рядок «§8.5 Налаштування обліку» — дописати підказки заголовків семи вкладок.

§5, пункт **12b** — зняти позначку й описати зроблене з посиланнями на рішення 98, 99, 103 і на нові підрозділи `architecture.md`, як це зроблено в решті виконаних пунктів.

- [ ] **Крок 4: Перевірити, що документація не бреше**

```bash
grep -n "12b" docs/status.md
grep -rn "InfoHint\|GuidanceAlert" docs/
```

Очікується: жодної згадки 12b як майбутньої роботи; обидва компоненти згадані в `docs/rules/renderer.md` §6c і в `docs/architecture.md`.

- [ ] **Крок 5: Комміт**

```bash
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" add docs/
git -c user.name="neskor" -c user.email="bogdaneskor@gmail.com" commit -F - <<'MSG'
docs: record the onboarding renderer slice

Architecture gains the reasoning for two guidance components, for writing
their placement rule before placing anything, and for keeping a field's
dead end inline while a whole unusable screen gets a banner — the last of
which corrects the design spec, which had asked for one shape for both.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_017TXFEj46MkrSFsXygT7CHu
MSG
```

---

## Після виконання

1. Повний ручний прохід на свіжій базі, від встановлення до першої проведеної операції: чек-ліст → чотири кроки в порядку → перший документ → перша картка майна → перша операція. Це водночас перевірка того, що порядок кроків із 12a справді достатній, а не лише правдоподібний.
2. Попросити користувача прогнати `pnpm test` на Mac — бекенд-набір має лишитись зеленим (зріз його не торкався, але гейт є гейт).
3. Видалити цей файл (`docs/superpowers/plans/README.md`: виконаний план не накопичується).
4. Наступний пункт чек-ліста — **13. Міграційний скрипт Excel**; він спирається на 12a і потребує власного брейнштормінгу.
